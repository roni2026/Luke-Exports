begin;

create table public.staff_overtime (
  work_date date not null references public.staff_attendance_days(work_date),
  employee_id uuid not null references public.employees(id),
  starts_at time not null,
  ends_at time not null,
  reason text not null check (length(btrim(reason)) between 1 and 240),
  minutes integer generated always as ((extract(epoch from (ends_at-starts_at))::integer)/60) stored,
  revision uuid not null default gen_random_uuid(),
  removed_at timestamptz,
  primary key (work_date,employee_id),
  check (starts_at<ends_at and ends_at<'24:00' and
    extract(second from starts_at)=0 and extract(second from ends_at)=0)
);
create index staff_overtime_employee_days on public.staff_overtime(employee_id,work_date) where removed_at is null;
alter table public.staff_overtime enable row level security;
revoke all on public.staff_overtime from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided',
  'attendance_batch_saved','attendance_batch_undone','attendance_month_approved','attendance_month_locked',
  'schedule_shift_created','schedule_recurring_changed','schedule_override_changed','overtime_saved','overtime_removed'
));

create function public.staff_overtime_problem(p_employee uuid,p_day date) returns text
language sql stable set search_path = '' as $$
  select case
    when not exists (select 1 from public.employees e where e.id=p_employee and e.status<>'Draft'
      and (e.date_of_joining is null or e.date_of_joining<=p_day)
      and (e.status='Active' or e.date_of_leaving>=p_day)) then 'employee'
    when exists (select 1 from public.attendance a where a.employee_id=p_employee and a.work_date=p_day)
      or exists (select 1 from public.leave_records l where l.employee_id=p_employee and l.status='Approved'
        and p_day between l.from_date and l.to_date) then 'legacy'
    when exists (select 1 from public.staff_leave_requests r where r.employee_id=p_employee and r.status='Approved'
      and p_day between r.from_date and r.to_date) then 'leave'
    when not exists (select 1 from public.staff_attendance_entries a
      where a.employee_id=p_employee and a.work_date=p_day and a.status in ('Present','Half day') and a.clock_in<>'') then 'attendance'
  end;
$$;

create function public.read_staff_overtime(p_actor uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare period date; zero uuid := '00000000-0000-0000-0000-000000000000';
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_day is null or p_day not between '2000-01-01' and least('2199-12-31'::date,(now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Invalid overtime date' using errcode='22023';
  end if;
  period := date_trunc('month',p_day::timestamp)::date;
  return jsonb_build_object(
    'month_status',coalesce((select status from public.staff_attendance_months where month=period),'Open'),
    'day_revision',coalesce((select revision from public.staff_attendance_days where work_date=p_day),zero),
    'people',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'name',e.full_name,'code',e.employee_code,
      'clock_in',a.clock_in,'clock_out',a.clock_out,'status',a.status,
      'problem',public.staff_overtime_problem(e.id,p_day),
      'revision',coalesce(o.revision,zero),
      'entry',case when o.removed_at is null and o.employee_id is not null then jsonb_build_object(
        'start',left(o.starts_at::text,5),'end',left(o.ends_at::text,5),'minutes',o.minutes,'reason',o.reason) end)
      order by e.full_name,e.employee_code,e.id)
      from public.staff_attendance_entries a join public.employees e on e.id=a.employee_id
      left join public.staff_overtime o on o.employee_id=e.id and o.work_date=p_day
      where a.work_date=p_day and e.status<>'Draft'),'[]'),
    'month_days',coalesce((select jsonb_agg(to_jsonb(d) order by d.work_date desc) from (
      select work_date,count(*) as entries,sum(minutes) as minutes from public.staff_overtime
      where work_date between period and (period+interval '1 month')::date-1 and removed_at is null group by work_date
    ) d),'[]')
  );
end $$;

create function public.save_staff_overtime(p_actor uuid,p_employee uuid,p_day date,p_day_revision uuid,p_revision uuid,p_kind text,p_input jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  now_india timestamp := now() at time zone 'Asia/Kolkata';
  day_version uuid;
  row_before public.staff_overtime;
  actual public.staff_attendance_entries;
  t_start text := p_input->>'start';
  t_end text := p_input->>'end';
  note text := btrim(p_input->>'reason');
  period date;
  event text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_day is null or p_day not between '2000-01-01' and least('2199-12-31'::date,now_india::date)
    or p_day_revision is null or p_revision is null or not coalesce(p_kind in ('save','remove'),false) then
    raise exception 'Invalid overtime entry' using errcode='22023';
  end if;
  -- Attendance writers take the date lock before employee locks. Leave approval
  -- shares the employee lock so it cannot race a new overtime entry.
  select revision into day_version from public.staff_attendance_days where work_date=p_day for update;
  if not found then raise exception 'Saved attendance required' using errcode='P9001'; end if;
  perform 1 from public.employees where id=p_employee and status<>'Draft' for update;
  if not found then raise exception 'Employee unavailable' using errcode='P9001'; end if;
  if day_version<>p_day_revision then raise exception 'Attendance changed' using errcode='40001'; end if;
  select * into row_before from public.staff_overtime where work_date=p_day and employee_id=p_employee;
  if p_revision<>coalesce(row_before.revision,'00000000-0000-0000-0000-000000000000'::uuid) then
    raise exception 'Overtime changed' using errcode='40001';
  end if;
  period := date_trunc('month',p_day::timestamp)::date;
  if p_kind='save' then
    if public.staff_overtime_problem(p_employee,p_day) is not null then
      raise exception 'Attendance is not eligible for overtime' using errcode='P9001';
    end if;
    if t_start is null or t_end is null or note is null or length(note) not between 1 and 240
      or t_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or t_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or t_start>=t_end then raise exception 'Invalid overtime interval' using errcode='22023'; end if;
    select * into actual from public.staff_attendance_entries where work_date=p_day and employee_id=p_employee;
    if t_start<actual.clock_in or t_end>actual.clock_out or (p_day=now_india::date and t_end::time>now_india::time) then
      raise exception 'Overtime must be within completed attendance' using errcode='P9002';
    end if;
    perform public.bump_staff_attendance_month(period);
    insert into public.staff_overtime(work_date,employee_id,starts_at,ends_at,reason)
      values (p_day,p_employee,t_start::time,t_end::time,note)
      on conflict (work_date,employee_id) do update set starts_at=excluded.starts_at,ends_at=excluded.ends_at,
        reason=excluded.reason,removed_at=null,revision=gen_random_uuid();
    event := 'overtime_saved';
  else
    if row_before.employee_id is null or row_before.removed_at is not null then
      raise exception 'No current overtime entry' using errcode='22023';
    end if;
    perform public.bump_staff_attendance_month(period);
    update public.staff_overtime set removed_at=now(),revision=gen_random_uuid()
      where work_date=p_day and employee_id=p_employee;
    event := 'overtime_removed';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'overtime',event,event);
end $$;

-- Check the final attendance state rather than each insert or delete:
-- daily undo restores entries by deleting and reinserting inside one transaction.
create function public.guard_staff_attendance_overtime() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.staff_overtime o left join public.staff_attendance_entries a
      on a.work_date=o.work_date and a.employee_id=o.employee_id
    where o.work_date=new.work_date and o.removed_at is null and
      (a.employee_id is null or a.status not in ('Present','Half day')
        or a.clock_in='' or a.clock_in>left(o.starts_at::text,5) or a.clock_out<left(o.ends_at::text,5))
  ) then raise exception 'Attendance would invalidate overtime' using errcode='P9003'; end if;
  return new;
end $$;
create trigger staff_attendance_day_overtime before update of revision on public.staff_attendance_days
  for each row when (old.revision is distinct from new.revision) execute function public.guard_staff_attendance_overtime();

create function public.guard_staff_leave_overtime() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.staff_overtime where employee_id=new.employee_id and removed_at is null
    and work_date between new.from_date and new.to_date) then
    raise exception 'Approved leave would overlap overtime' using errcode='P9004';
  end if;
  return new;
end $$;
create trigger staff_leave_overtime before insert or update of status,from_date,to_date,employee_id on public.staff_leave_requests
  for each row when (new.status='Approved') execute function public.guard_staff_leave_overtime();

revoke all on function public.staff_overtime_problem(uuid,date),public.read_staff_overtime(uuid,date),
  public.save_staff_overtime(uuid,uuid,date,uuid,uuid,text,jsonb),
  public.guard_staff_attendance_overtime(),public.guard_staff_leave_overtime() from public,anon,authenticated,service_role;
grant execute on function public.read_staff_overtime(uuid,date),public.save_staff_overtime(uuid,uuid,date,uuid,uuid,text,jsonb) to service_role;
commit;
