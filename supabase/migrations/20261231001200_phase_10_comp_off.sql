begin;

create table public.staff_comp_off (
  sequence_id bigint generated always as identity primary key,
  work_date date not null references public.staff_attendance_days(work_date),
  employee_id uuid not null references public.employees(id),
  half_units integer not null check (half_units in (1,2)),
  off_source text not null check (off_source in ('override','recurring')),
  reason text not null check (length(btrim(reason)) between 1 and 240),
  granted_at timestamptz not null default now(),
  granted_by uuid not null references public.app_users(id),
  revision uuid not null default gen_random_uuid(),
  reversed_at timestamptz,
  reversed_by uuid references public.app_users(id),
  reversal_reason text check (length(btrim(reversal_reason)) between 1 and 240),
  check (num_nonnulls(reversed_at,reversed_by,reversal_reason) in (0,3))
);
create unique index staff_comp_off_current on public.staff_comp_off(work_date,employee_id) where reversed_at is null;
create index staff_comp_off_history on public.staff_comp_off(work_date,employee_id,sequence_id desc);
create index staff_comp_off_employee on public.staff_comp_off(employee_id,work_date) where reversed_at is null;
alter table public.staff_comp_off enable row level security;
revoke all on public.staff_comp_off from public,anon,authenticated,service_role;
revoke all on sequence public.staff_comp_off_sequence_id_seq from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided',
  'attendance_batch_saved','attendance_batch_undone','attendance_month_approved','attendance_month_locked',
  'schedule_shift_created','schedule_recurring_changed','schedule_override_changed','overtime_saved','overtime_removed',
  'comp_off_granted','comp_off_reversed'
));

create function public.staff_comp_off_problem(p_employee uuid,p_day date,p_off jsonb) returns text
language sql stable set search_path = '' as $$
  select case
    when public.staff_overtime_problem(p_employee,p_day) is not null then 'attendance'
    when not coalesce(p_off->>'off'='true' and p_off->>'source' in ('recurring','override'),false) then 'schedule'
    when exists (select 1 from public.staff_overtime where employee_id=p_employee and work_date=p_day and removed_at is null) then 'overtime'
    when p_day=(now() at time zone 'Asia/Kolkata')::date and exists (
      select 1 from public.staff_attendance_entries where employee_id=p_employee and work_date=p_day
        and nullif(clock_out,'')::time>(now() at time zone 'Asia/Kolkata')::time) then 'incomplete'
  end;
$$;

create function public.read_staff_comp_off(p_actor uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare period date; zero uuid := '00000000-0000-0000-0000-000000000000';
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_day is null or p_day not between '2000-01-01' and least('2199-12-31'::date,(now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Invalid work date' using errcode='22023';
  end if;
  period := date_trunc('month',p_day::timestamp)::date;
  return jsonb_build_object(
    'month_status',coalesce((select status from public.staff_attendance_months where month=period),'Open'),
    'day_revision',coalesce((select revision from public.staff_attendance_days where work_date=p_day),zero),
    'people',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'name',e.full_name,'code',e.employee_code,'clock_in',a.clock_in,'clock_out',a.clock_out,'status',a.status,
      'off_source',s.effective->>'source','off',coalesce(s.effective->>'off'='true',false),
      'problem',public.staff_comp_off_problem(e.id,p_day,s.effective),
      'schedule_revision',coalesce(sr.revision,zero),'revision',coalesce(c.revision,zero),
      'active',coalesce(c.sequence_id is not null and c.reversed_at is null,false))
      order by e.full_name,e.employee_code,e.id)
      from public.staff_attendance_entries a join public.employees e on e.id=a.employee_id
      cross join lateral (select public.staff_schedule_for_day(e.id,p_day) as effective) s
      left join public.staff_schedule_revisions sr on sr.employee_id=e.id
      left join lateral (select sequence_id,revision,reversed_at from public.staff_comp_off c
        where c.employee_id=e.id and c.work_date=p_day order by sequence_id desc limit 1) c on true
      where a.work_date=p_day and e.status<>'Draft'),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.revision,'employee_id',e.id,'name',e.full_name,'code',e.employee_code,'half_units',c.half_units,
      'reason',c.reason,'off_source',c.off_source,'reversal_reason',c.reversal_reason) order by c.sequence_id desc)
      from public.staff_comp_off c join public.employees e on e.id=c.employee_id where c.work_date=p_day),'[]'),
    'month_days',coalesce((select jsonb_agg(to_jsonb(d) order by d.work_date desc) from (
      select work_date,sum(half_units) as half_units,count(*) as entries from public.staff_comp_off
      where work_date>=period and work_date<(period+interval '1 month')::date and reversed_at is null group by work_date
    ) d),'[]')
  );
end $$;

create function public.save_staff_comp_off(p_actor uuid,p_employee uuid,p_day date,p_day_revision uuid,
  p_schedule_revision uuid,p_revision uuid,p_kind text,p_half_units integer,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  day_version uuid;
  schedule_version uuid;
  current_credit public.staff_comp_off;
  effective jsonb;
  label text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_day is null or p_day not between '2000-01-01' and least('2199-12-31'::date,(now() at time zone 'Asia/Kolkata')::date)
    or num_nulls(p_day_revision,p_schedule_revision,p_revision)<>0
    or not coalesce(p_kind in ('grant','reverse'),false)
    or not coalesce(length(btrim(p_reason)) between 1 and 240,false)
    or (p_kind='grant' and not coalesce(p_half_units in (1,2),false))
    or (p_kind='reverse' and p_half_units is not null) then
    raise exception 'Invalid comp-off entry' using errcode='22023';
  end if;
  -- Shared lock order with attendance and overtime: day, employee, month.
  select revision into day_version from public.staff_attendance_days where work_date=p_day for update;
  if not found then raise exception 'Saved attendance required' using errcode='PA001'; end if;
  perform 1 from public.employees where id=p_employee and status<>'Draft' for update;
  if not found then raise exception 'Employee unavailable' using errcode='PA001'; end if;
  select revision into schedule_version from public.staff_schedule_revisions where employee_id=p_employee;
  select * into current_credit from public.staff_comp_off
    where employee_id=p_employee and work_date=p_day order by sequence_id desc limit 1;
  if p_day_revision<>day_version or p_schedule_revision<>coalesce(schedule_version,zero)
    or p_revision<>coalesce(current_credit.revision,zero) then
    raise exception 'Comp-off review changed' using errcode='40001';
  end if;
  perform public.bump_staff_attendance_month(date_trunc('month',p_day::timestamp)::date);
  if p_kind='grant' then
    effective := public.staff_schedule_for_day(p_employee,p_day);
    if (current_credit.sequence_id is not null and current_credit.reversed_at is null)
      or public.staff_comp_off_problem(p_employee,p_day,effective) is not null then
      raise exception 'Comp-off requires eligible worked off day without a current credit or overtime' using errcode='PA001';
    end if;
    insert into public.staff_comp_off(employee_id,work_date,half_units,off_source,reason,granted_by)
      values (p_employee,p_day,p_half_units,effective->>'source',btrim(p_reason),p_actor);
    label := 'comp_off_granted';
  else
    if current_credit.sequence_id is null or current_credit.reversed_at is not null then
      raise exception 'No current comp-off credit' using errcode='PA001';
    end if;
    update public.staff_comp_off set reversed_at=now(),reversed_by=p_actor,
      reversal_reason=btrim(p_reason),revision=gen_random_uuid() where sequence_id=current_credit.sequence_id;
    label := 'comp_off_reversed';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'comp-off',label,label);
end $$;

create function public.guard_staff_comp_off() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name='staff_attendance_days' then
    if exists (select 1 from public.staff_comp_off c left join public.staff_attendance_entries a
      on a.work_date=c.work_date and a.employee_id=c.employee_id
      where c.work_date=new.work_date and c.reversed_at is null and
        (a.employee_id is null or a.status not in ('Present','Half day') or a.clock_in=''
         or (c.work_date=(now() at time zone 'Asia/Kolkata')::date and
            nullif(a.clock_out,'')::time>(now() at time zone 'Asia/Kolkata')::time))) then
      raise exception 'Attendance would invalidate comp-off' using errcode='PA002';
    end if;
  elsif tg_table_name='staff_leave_requests' then
    if exists (select 1 from public.staff_comp_off where employee_id=new.employee_id and reversed_at is null
      and work_date between new.from_date and new.to_date) then
      raise exception 'Approved leave would overlap comp-off' using errcode='PA002';
    end if;
  elsif tg_table_name='staff_overtime' then
    if exists (select 1 from public.staff_comp_off where employee_id=new.employee_id and work_date=new.work_date and reversed_at is null) then
      raise exception 'Overtime would overlap comp-off' using errcode='PA002';
    end if;
  elsif tg_table_name='staff_schedule_revisions' then
    -- Schedule mutations cannot backdate. Check the same-day credit after applying the new schedule.
    if exists (select 1 from public.staff_comp_off c where c.employee_id=new.employee_id and c.reversed_at is null
      and c.work_date=(now() at time zone 'Asia/Kolkata')::date and
      (public.staff_schedule_for_day(c.employee_id,c.work_date)->>'off') is distinct from 'true') then
      raise exception 'Schedule would invalidate comp-off' using errcode='PA002';
    end if;
  end if;
  return new;
end $$;
create trigger staff_attendance_day_comp_off before update of revision on public.staff_attendance_days
  for each row when (old.revision is distinct from new.revision) execute function public.guard_staff_comp_off();
create trigger staff_leave_comp_off before insert or update of status,from_date,to_date,employee_id on public.staff_leave_requests
  for each row when (new.status='Approved') execute function public.guard_staff_comp_off();
create trigger staff_overtime_comp_off before insert or update on public.staff_overtime
  for each row when (new.removed_at is null) execute function public.guard_staff_comp_off();
create trigger staff_schedule_comp_off after insert or update on public.staff_schedule_revisions
  for each row execute function public.guard_staff_comp_off();

revoke all on function public.staff_comp_off_problem(uuid,date,jsonb),public.read_staff_comp_off(uuid,date),
  public.save_staff_comp_off(uuid,uuid,date,uuid,uuid,uuid,text,integer,text),public.guard_staff_comp_off()
  from public,anon,authenticated,service_role;
grant execute on function public.read_staff_comp_off(uuid,date),
  public.save_staff_comp_off(uuid,uuid,date,uuid,uuid,uuid,text,integer,text) to service_role;
commit;
