begin;

create table public.staff_attendance_months (
  month date primary key check (month between '2000-01-01' and '2199-12-01' and extract(day from month)=1),
  status text not null default 'Open' check (status in ('Open','Approved','Locked')),
  revision uuid not null default '00000000-0000-0000-0000-000000000000',
  frozen_rows jsonb,
  approved_at timestamptz,
  locked_at timestamptz,
  check ((status='Open' and frozen_rows is null and approved_at is null and locked_at is null) or
    (status in ('Approved','Locked') and jsonb_typeof(frozen_rows)='array' and frozen_rows is not null
      and approved_at is not null and (status='Locked')=(locked_at is not null)))
);
alter table public.staff_attendance_months enable row level security;
revoke all on public.staff_attendance_months from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided',
  'attendance_batch_saved','attendance_batch_undone','attendance_month_approved','attendance_month_locked'
));

-- A guarded mutation and closeout contend on the same row. An exception
-- rolls back both the attempted data change and any earlier revisions it touched.
create function public.bump_staff_attendance_month(p_month date) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.staff_attendance_months(month,revision) values (p_month,gen_random_uuid())
    on conflict (month) do update set revision=excluded.revision
    where public.staff_attendance_months.status='Open';
  if not found then
    raise exception 'Attendance month is closed' using errcode='P6001';
  end if;
end $$;

create function public.guard_staff_attendance_day() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Phase 5 writes and undo both advance the day row's revision in
  -- the same transaction as entry and history changes.
  perform public.bump_staff_attendance_month(date_trunc('month',new.work_date::timestamp)::date);
  return new;
end $$;
create trigger staff_attendance_day_closeout before update of revision on public.staff_attendance_days
  for each row when (old.revision is distinct from new.revision) execute function public.guard_staff_attendance_day();

create function public.guard_staff_leave_closeout() returns trigger
language plpgsql set search_path = '' as $$
declare affected_month date;
begin
  -- Requests themselves do not affect attendance. Approval and cancellation
  -- of approved leave do. Lock all affected months in chronological order.
  for affected_month in
    select distinct m::date from (
      select old.from_date as starts,old.to_date as ends where tg_op<>'INSERT' and old.status='Approved'
      union all
      select new.from_date,new.to_date where tg_op<>'DELETE' and new.status='Approved'
    ) r cross join lateral generate_series(date_trunc('month',r.starts::timestamp),
      date_trunc('month',r.ends::timestamp),interval '1 month') m order by 1
  loop
    perform public.bump_staff_attendance_month(affected_month);
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger staff_leave_closeout before insert or update of status,from_date,to_date,employee_id or delete
  on public.staff_leave_requests for each row execute function public.guard_staff_leave_closeout();

create function public.staff_attendance_month_has_legacy(p_month date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.attendance where work_date>=p_month and work_date<p_month+interval '1 month')
    or exists (select 1 from public.leave_records where status='Approved' and from_date<p_month+interval '1 month' and to_date>=p_month)
    or exists (select 1 from public.payroll_runs where month=p_month and status in ('Approved','Locked'));
$$;

create function public.staff_attendance_month_rows(p_month date,p_until date) returns jsonb
language sql stable set search_path = '' as $$
  with approved as (
    select r.employee_id,g::date as work_date,'Leave'::text as label
      from public.staff_leave_requests r
      cross join lateral generate_series(greatest(r.from_date,p_month)::timestamp,
        least(r.to_date,p_until)::timestamp,interval '1 day') g
      where r.status='Approved' and r.from_date<=p_until and r.to_date>=p_month
  ), effective as (
    select employee_id,work_date,label from approved
    union all
    select a.employee_id,a.work_date,a.status from public.staff_attendance_entries a
      where a.work_date between p_month and p_until and not exists
        (select 1 from approved l where l.employee_id=a.employee_id and l.work_date=a.work_date)
  ), totals as (
    select d.employee_id,
      count(*) filter (where label='Present') as present,
      count(*) filter (where label='Half day') as half_days,
      count(*) filter (where label='Absent') as absent,
      count(*) filter (where label='Weekly off') as weekly_off,
      count(*) filter (where label='Holiday') as holiday,
      count(*) filter (where label='Leave') as leave_days
    from effective d
    where not exists (select 1 from public.attendance a where a.employee_id=d.employee_id and a.work_date=d.work_date)
      and not exists (select 1 from public.leave_records r where r.employee_id=d.employee_id
        and r.status='Approved' and d.work_date between r.from_date and r.to_date)
    group by d.employee_id
  )
  select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('name',e.full_name,'code',e.employee_code)
    order by e.full_name,e.employee_code,e.id),'[]'::jsonb)
    from totals t join public.employees e on e.id=t.employee_id;
$$;

create function public.read_staff_attendance_month(p_actor uuid,p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  day_india date := (now() at time zone 'Asia/Kolkata')::date;
  state public.staff_attendance_months;
  legacy boolean;
  report jsonb;
  until_day date;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_month is null or p_month not between '2000-01-01' and '2199-12-01'
    or extract(day from p_month)<>1 or p_month>day_india then
    raise exception 'Invalid attendance month' using errcode='22023';
  end if;
  select * into state from public.staff_attendance_months where month=p_month;
  legacy := public.staff_attendance_month_has_legacy(p_month);
  until_day := least(day_india,(p_month+interval '1 month')::date-1);
  report := coalesce(state.frozen_rows,public.staff_attendance_month_rows(p_month,until_day));
  return jsonb_build_object('month',p_month,'through',until_day,
    'status',coalesce(state.status,'Open'),'revision',coalesce(state.revision,'00000000-0000-0000-0000-000000000000'::uuid),
    'approved_at',state.approved_at,'locked_at',state.locked_at,'legacy',legacy,'rows',report,
    'can_approve',coalesce(state.status,'Open')='Open' and not legacy and jsonb_array_length(report)>0
      and p_month<date_trunc('month',day_india::timestamp)::date);
end $$;

create function public.read_staff_attendance_month_status(p_actor uuid,p_month date) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  return coalesce((select status from public.staff_attendance_months where month=p_month),'Open');
end $$;

create function public.close_staff_attendance_month(p_actor uuid,p_month date,p_revision uuid,p_target text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  day_india date := (now() at time zone 'Asia/Kolkata')::date;
  state public.staff_attendance_months;
  report jsonb;
  event text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_month is null or p_month not between '2000-01-01' and '2199-12-01' or extract(day from p_month)<>1 or
    p_month>=date_trunc('month',day_india::timestamp)::date or p_revision is null or
    not coalesce(p_target in ('Approved','Locked'),false) then
    raise exception 'Only a completed month can be closed' using errcode='22023';
  end if;
  insert into public.staff_attendance_months(month) values (p_month) on conflict do nothing;
  select * into state from public.staff_attendance_months where month=p_month for update;
  if state.status=p_target then return public.read_staff_attendance_month(p_actor,p_month); end if;
  if state.revision<>p_revision then raise exception 'Review is stale' using errcode='40001'; end if;
  if p_target='Approved' and state.status='Open' then
    if public.staff_attendance_month_has_legacy(p_month) then
      raise exception 'Legacy time records present' using errcode='P6002';
    end if;
    report := public.staff_attendance_month_rows(p_month,(p_month+interval '1 month')::date-1);
    if jsonb_array_length(report)=0 then raise exception 'Nothing to approve' using errcode='P6003'; end if;
    update public.staff_attendance_months set status='Approved',frozen_rows=report,revision=gen_random_uuid(),approved_at=now()
      where month=p_month;
    event := 'attendance_month_approved';
  elsif p_target='Locked' and state.status='Approved' then
    update public.staff_attendance_months set status='Locked',revision=gen_random_uuid(),locked_at=now() where month=p_month;
    event := 'attendance_month_locked';
  else
    raise exception 'Invalid closeout transition' using errcode='22023';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'attendance',event,event);
  return public.read_staff_attendance_month(p_actor,p_month);
end $$;

revoke all on function public.bump_staff_attendance_month(date),public.guard_staff_attendance_day(),public.guard_staff_leave_closeout(),
  public.staff_attendance_month_has_legacy(date),public.staff_attendance_month_rows(date,date),
  public.read_staff_attendance_month(uuid,date),public.read_staff_attendance_month_status(uuid,date),
  public.close_staff_attendance_month(uuid,date,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.read_staff_attendance_month(uuid,date),public.read_staff_attendance_month_status(uuid,date),
  public.close_staff_attendance_month(uuid,date,uuid,text) to service_role;
commit;
