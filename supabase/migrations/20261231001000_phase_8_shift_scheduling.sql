begin;

create table public.staff_shift_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  starts_at text not null check (starts_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ends_at text not null check (ends_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ends_at<>starts_at),
  weekly_off integer[] not null check (cardinality(weekly_off)<=6 and
    weekly_off <@ array[0,1,2,3,4,5,6] and array_position(weekly_off,null) is null)
);
create unique index staff_shift_names on public.staff_shift_templates(lower(name));
create table public.staff_shift_recurring (
  employee_id uuid not null references public.employees(id),
  starts_on date not null check (starts_on between '2000-01-01' and '2199-12-31'),
  employment_start date,
  shift_id uuid references public.staff_shift_templates(id),
  primary key (employee_id,starts_on)
);
create table public.staff_shift_overrides (
  employee_id uuid not null references public.employees(id),
  work_date date not null check (work_date between '2000-01-01' and '2199-12-31'),
  employment_start date,
  shift_id uuid references public.staff_shift_templates(id),
  primary key (employee_id,work_date)
);
create table public.staff_schedule_revisions (
  employee_id uuid primary key references public.employees(id),
  revision uuid not null
);
alter table public.staff_shift_templates enable row level security;
alter table public.staff_shift_recurring enable row level security;
alter table public.staff_shift_overrides enable row level security;
alter table public.staff_schedule_revisions enable row level security;
revoke all on public.staff_shift_templates,public.staff_shift_recurring,public.staff_shift_overrides,public.staff_schedule_revisions
  from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided',
  'attendance_batch_saved','attendance_batch_undone','attendance_month_approved','attendance_month_locked',
  'schedule_shift_created','schedule_recurring_changed','schedule_override_changed'
));

create function public.staff_schedule_for_day(p_employee uuid,p_day date) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.shift_assignments l where l.employee_id=e.id and l.work_date=p_day)
      then jsonb_build_object('source','legacy','shift',null,'off',false)
    when (e.date_of_joining is not null and p_day<e.date_of_joining)
      or (e.status='Left' and (e.date_of_leaving is null or p_day>e.date_of_leaving)) then null
    when o.employee_id is not null then
      jsonb_build_object('source','override','shift',to_jsonb(v),'off',o.shift_id is null)
    when v2.id is not null then
      jsonb_build_object('source','recurring','shift',to_jsonb(v2),'off',extract(dow from p_day)::int=any(v2.weekly_off))
    end
    from public.employees e
    left join public.staff_shift_overrides o on o.employee_id=e.id and o.work_date=p_day
      and o.employment_start is not distinct from e.date_of_joining
    left join public.staff_shift_templates v on v.id=o.shift_id
    left join lateral (select shift_id from public.staff_shift_recurring a
      where a.employee_id=e.id and a.starts_on<=p_day and a.employment_start is not distinct from e.date_of_joining
      order by a.starts_on desc limit 1) r on true
    left join public.staff_shift_templates v2 on v2.id=r.shift_id
    where e.id=p_employee and e.status<>'Draft';
$$;

create function public.read_staff_day_schedule(p_actor uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_day is null or p_day not between '2000-01-01' and '2199-12-31' then
    raise exception 'Invalid schedule date' using errcode='22023';
  end if;
  return coalesce((select jsonb_object_agg(d.id,d.schedule) filter (where d.schedule is not null) from (
    select id,public.staff_schedule_for_day(id,p_day) as schedule from public.employees where status<>'Draft'
  ) d),'{}');
end $$;

create function public.read_staff_schedule(p_actor uuid,p_employee uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  emp public.employees;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_day is null or p_day not between '2000-01-01' and '2199-12-31' then
    raise exception 'Invalid schedule date' using errcode='22023';
  end if;
  select * into emp from public.employees where id=p_employee and status<>'Draft';
  return jsonb_build_object(
    'templates',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.id) from public.staff_shift_templates t),'[]'),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.full_name,'code',e.employee_code,'active',e.status='Active')
      order by e.full_name,e.employee_code,e.id) from public.employees e where e.status<>'Draft'),'[]'),
    'selection',case when emp.id is not null then jsonb_build_object(
      'id',emp.id,'can_edit',emp.status='Active' and p_day between today and today+366
        and (emp.date_of_joining is null or p_day>=emp.date_of_joining),
      'effective',public.staff_schedule_for_day(emp.id,p_day),
      'revision',coalesce((select revision from public.staff_schedule_revisions where employee_id=emp.id),
        '00000000-0000-0000-0000-000000000000'::uuid),
      'override',(select jsonb_build_object('shift_id',v.shift_id) from public.staff_shift_overrides v
        where v.employee_id=emp.id and v.work_date=p_day and v.employment_start is not distinct from emp.date_of_joining),
      'recurring',coalesce((select jsonb_agg(to_jsonb(r) order by r.starts_on desc) from (
        select a.starts_on,a.shift_id,a.employment_start is not distinct from emp.date_of_joining as current_employment
        from public.staff_shift_recurring a where a.employee_id=emp.id order by a.starts_on desc limit 50
      ) r),'[]'),
      'at_date',(select jsonb_build_object('shift_id',a.shift_id) from public.staff_shift_recurring a
        where a.employee_id=emp.id and a.starts_on=p_day and a.employment_start is not distinct from emp.date_of_joining)
    ) end);
end $$;

create function public.create_staff_shift(p_actor uuid,p_name text,p_start text,p_end text,p_off integer[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 60 or p_start is null or p_end is null
    or p_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_start=p_end
    or p_off is null or cardinality(p_off)>6 or not (p_off <@ array[0,1,2,3,4,5,6])
    or cardinality(p_off)<>(select count(distinct d) from unnest(p_off) d) then
    raise exception 'Invalid shift template' using errcode='22023';
  end if;
  insert into public.staff_shift_templates(name,starts_at,ends_at,weekly_off)
    values (btrim(p_name),p_start,p_end,array(select d from unnest(p_off) d order by d));
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'schedule','schedule_shift_created','schedule_shift_created');
end $$;

create function public.save_staff_schedule(p_actor uuid,p_employee uuid,p_day date,p_revision uuid,p_kind text,p_shift uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  emp public.employees;
  current_revision uuid;
  event text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_day is null or p_day not between today and today+366 or p_day>'2199-12-31'
    or p_revision is null or not coalesce(p_kind in ('recurring','override','clear_recurring','clear_override'),false)
    or (p_kind in ('clear_recurring','clear_override') and p_shift is not null) then
    raise exception 'Invalid schedule change' using errcode='22023';
  end if;
  select * into emp from public.employees where id=p_employee for update;
  if not found or emp.status<>'Active' or p_day<emp.date_of_joining then
    raise exception 'Employee cannot be scheduled on this date' using errcode='P8001';
  end if;
  select revision into current_revision from public.staff_schedule_revisions where employee_id=p_employee;
  if p_revision<>coalesce(current_revision,'00000000-0000-0000-0000-000000000000'::uuid) then
    raise exception 'Schedule changed' using errcode='40001';
  end if;
  if p_shift is not null and not exists (select 1 from public.staff_shift_templates where id=p_shift) then
    raise exception 'Unknown shift' using errcode='22023';
  end if;
  if p_kind in ('override','clear_override') and exists (select 1 from public.shift_assignments
      where employee_id=p_employee and work_date=p_day) then
    raise exception 'Legacy schedule cannot be overridden' using errcode='P8002';
  end if;
  if p_kind='recurring' then
    insert into public.staff_shift_recurring(employee_id,starts_on,shift_id,employment_start)
      values (p_employee,p_day,p_shift,emp.date_of_joining)
      on conflict (employee_id,starts_on) do update set shift_id=excluded.shift_id,employment_start=excluded.employment_start
      where (public.staff_shift_recurring.shift_id,public.staff_shift_recurring.employment_start)
        is distinct from (excluded.shift_id,excluded.employment_start);
  elsif p_kind='clear_recurring' then
    delete from public.staff_shift_recurring
      where employee_id=p_employee and starts_on=p_day and employment_start is not distinct from emp.date_of_joining;
  elsif p_kind='override' then
    insert into public.staff_shift_overrides(employee_id,work_date,shift_id,employment_start)
      values (p_employee,p_day,p_shift,emp.date_of_joining)
      on conflict (employee_id,work_date) do update set shift_id=excluded.shift_id,employment_start=excluded.employment_start
      where (public.staff_shift_overrides.shift_id,public.staff_shift_overrides.employment_start)
        is distinct from (excluded.shift_id,excluded.employment_start);
  else
    delete from public.staff_shift_overrides
      where employee_id=p_employee and work_date=p_day and employment_start is not distinct from emp.date_of_joining;
  end if;
  if not found then return; end if;
  insert into public.staff_schedule_revisions(employee_id,revision) values (p_employee,gen_random_uuid())
    on conflict (employee_id) do update set revision=excluded.revision;
  event := case when p_kind in ('recurring','clear_recurring') then 'schedule_recurring_changed' else 'schedule_override_changed' end;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'schedule',event,event);
end $$;

revoke all on function public.staff_schedule_for_day(uuid,date),public.read_staff_day_schedule(uuid,date),
  public.read_staff_schedule(uuid,uuid,date),public.create_staff_shift(uuid,text,text,text,integer[]),
  public.save_staff_schedule(uuid,uuid,date,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_staff_day_schedule(uuid,date),public.read_staff_schedule(uuid,uuid,date),
  public.create_staff_shift(uuid,text,text,text,integer[]),public.save_staff_schedule(uuid,uuid,date,uuid,text,uuid) to service_role;
commit;
