begin;

create table public.staff_attendance_days (
  work_date date primary key check (work_date between '2000-01-01' and '2199-12-31'),
  revision uuid not null default '00000000-0000-0000-0000-000000000000',
  latest_batch uuid
);
create table public.staff_attendance_entries (
  work_date date not null references public.staff_attendance_days(work_date),
  employee_id uuid not null references public.employees(id),
  status text not null check (status in ('Present','Absent','Half day','Weekly off','Holiday')),
  clock_in text not null default '',
  clock_out text not null default '',
  remarks text not null default '' check (length(remarks)<=240),
  primary key (work_date,employee_id),
  check ((clock_in='' and clock_out='') or
    (status in ('Present','Half day') and clock_in ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and clock_out ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and clock_out>clock_in))
);
create table public.staff_attendance_batches (
  id uuid primary key,
  work_date date not null references public.staff_attendance_days(work_date),
  source text not null check (source in ('manual','workbook')),
  prior_rows jsonb not null,
  saved_rows jsonb not null,
  saved_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table public.staff_attendance_days enable row level security;
alter table public.staff_attendance_entries enable row level security;
alter table public.staff_attendance_batches enable row level security;
revoke all on public.staff_attendance_days,public.staff_attendance_entries,public.staff_attendance_batches
  from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided',
  'attendance_batch_saved','attendance_batch_undone'
));

create function public.read_staff_attendance(p_actor uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_day is null or p_day not between '2000-01-01' and '2199-12-31' then
    raise exception 'Invalid attendance date' using errcode='22023';
  end if;
  return jsonb_build_object(
    'revision',coalesce((select revision from public.staff_attendance_days where work_date=p_day),
      '00000000-0000-0000-0000-000000000000'::uuid),
    'latest',(select jsonb_build_object('id',b.id,'source',b.source,'count',jsonb_array_length(b.saved_rows),'at',b.saved_at)
      from public.staff_attendance_days d join public.staff_attendance_batches b on b.id=d.latest_batch where d.work_date=p_day),
    'people',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'name',e.full_name,'code',e.employee_code,'active',e.status='Active',
      'eligible',e.status='Active' and (e.date_of_joining is null or e.date_of_joining<=p_day),
      'leave',l.code,'legacy',a.employee_id is not null or legacy_leave.found is not null,
      'entry',case when s.employee_id is not null then to_jsonb(s)-'work_date' end)
      order by e.full_name,e.employee_code,e.id)
      from public.employees e
      left join public.staff_attendance_entries s on s.employee_id=e.id and s.work_date=p_day
      left join public.attendance a on a.employee_id=e.id and a.work_date=p_day
      left join lateral (select code from public.staff_leave_requests where employee_id=e.id and status='Approved'
        and p_day between from_date and to_date limit 1) l on true
      left join lateral (select true as found from public.leave_records where employee_id=e.id and status='Approved'
        and p_day between from_date and to_date limit 1) legacy_leave on true
      where e.status<>'Draft' and (s.employee_id is not null or a.employee_id is not null or l.code is not null
        or legacy_leave.found is not null or (e.status='Active' and (e.date_of_joining is null or e.date_of_joining<=p_day)))), '[]')
  );
end $$;

create function public.save_staff_attendance(p_actor uuid,p_day date,p_revision uuid,p_batch uuid,p_source text,p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_day public.staff_attendance_days;
  batch public.staff_attendance_batches;
  ids uuid[];
  before_rows jsonb;
  changed_rows jsonb;
  event text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_day is null or p_day not between '2000-01-01' and (now() at time zone 'Asia/Kolkata')::date
    or p_batch is null or p_revision is null or not coalesce(p_source in ('manual','workbook','undo'),false) then
    raise exception 'Invalid attendance operation' using errcode='22023';
  end if;
  insert into public.staff_attendance_days(work_date) values (p_day) on conflict do nothing;
  select * into current_day from public.staff_attendance_days where work_date=p_day for update;
  select * into batch from public.staff_attendance_batches where id=p_batch;
  if found and batch.work_date=p_day then
    if p_source='undo' and batch.undone_at is not null then return jsonb_array_length(batch.saved_rows); end if;
    if p_source=batch.source and p_rows=batch.saved_rows and batch.undone_at is null then
      return jsonb_array_length(batch.saved_rows);
    end if;
  end if;
  if p_revision<>current_day.revision then
    raise exception 'Attendance changed' using errcode='40001';
  end if;
  if p_source='undo' then
    if current_day.latest_batch is distinct from p_batch or batch.id is null or batch.undone_at is not null then
      raise exception 'Batch no longer eligible for undo' using errcode='40001';
    end if;
    delete from public.staff_attendance_entries
      where work_date=p_day and employee_id in (select x.employee_id from jsonb_to_recordset(batch.saved_rows) as x(employee_id uuid));
    insert into public.staff_attendance_entries(work_date,employee_id,status,clock_in,clock_out,remarks)
      select p_day,x.employee_id,x.status,x.clock_in,x.clock_out,x.remarks
      from jsonb_to_recordset(batch.prior_rows) as x(employee_id uuid,status text,clock_in text,clock_out text,remarks text);
    update public.staff_attendance_batches set undone_at=now() where id=p_batch;
    update public.staff_attendance_days set revision=gen_random_uuid(),latest_batch=null where work_date=p_day;
    event := 'attendance_batch_undone';
    changed_rows := batch.saved_rows;
  else
    if jsonb_typeof(p_rows) is distinct from 'array' then
      raise exception 'Rows required' using errcode='22023';
    end if;
    if jsonb_array_length(p_rows) not between 1 and 500 then
      raise exception 'Invalid batch size' using errcode='22023';
    end if;
    select array_agg(distinct x.employee_id) into ids from jsonb_to_recordset(p_rows) as x(employee_id uuid);
    if array_position(ids,null) is not null or cardinality(ids)<>jsonb_array_length(p_rows) then
      raise exception 'Invalid or duplicate employee' using errcode='22023';
    end if;
    -- Serialize with employment and saved-leave changes on the same employee.
    perform 1 from public.employees where id=any(ids) order by id for update;
    if (select count(*) from public.employees where id=any(ids) and status='Active'
        and (date_of_joining is null or date_of_joining<=p_day))<>cardinality(ids) then
      raise exception 'Employee is not eligible' using errcode='P5001';
    end if;
    if exists (select 1 from public.staff_leave_requests where employee_id=any(ids) and status='Approved'
        and p_day between from_date and to_date) then
      raise exception 'Approved leave exists' using errcode='P5002';
    end if;
    if exists (select 1 from public.attendance where employee_id=any(ids) and work_date=p_day)
        or exists (select 1 from public.leave_records where employee_id=any(ids) and status='Approved'
          and p_day between from_date and to_date) then
      raise exception 'Legacy attendance or approved leave exists' using errcode='P5003';
    end if;
    select coalesce(jsonb_agg(to_jsonb(s)-'work_date' order by s.employee_id),'[]') into before_rows
      from public.staff_attendance_entries s where s.work_date=p_day and s.employee_id=any(ids);
    -- An unchanged import has no side effects and does not displace the undo target.
    if not exists (
      select 1 from jsonb_to_recordset(p_rows) as x(employee_id uuid,status text,clock_in text,clock_out text,remarks text)
      left join public.staff_attendance_entries s on s.employee_id=x.employee_id and s.work_date=p_day
      where s.employee_id is null or (x.status,x.clock_in,x.clock_out,x.remarks)
        is distinct from (s.status,s.clock_in,s.clock_out,s.remarks)
    ) then return 0; end if;
    insert into public.staff_attendance_entries(work_date,employee_id,status,clock_in,clock_out,remarks)
      select p_day,x.employee_id,x.status,x.clock_in,x.clock_out,x.remarks
      from jsonb_to_recordset(p_rows) as x(employee_id uuid,status text,clock_in text,clock_out text,remarks text)
      on conflict (work_date,employee_id) do update set
      status=excluded.status,clock_in=excluded.clock_in,clock_out=excluded.clock_out,remarks=excluded.remarks;
    insert into public.staff_attendance_batches(id,work_date,source,prior_rows,saved_rows)
      values (p_batch,p_day,p_source,before_rows,p_rows);
    update public.staff_attendance_days set revision=gen_random_uuid(),latest_batch=p_batch where work_date=p_day;
    event := 'attendance_batch_saved';
    changed_rows := p_rows;
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'attendance',event,event);
  return jsonb_array_length(changed_rows);
end $$;

revoke all on function public.read_staff_attendance(uuid,date),public.save_staff_attendance(uuid,date,uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.read_staff_attendance(uuid,date),public.save_staff_attendance(uuid,date,uuid,uuid,text,jsonb) to service_role;
commit;
