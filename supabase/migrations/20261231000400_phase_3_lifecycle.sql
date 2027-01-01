begin;

create unique index checklists_employee_kind_item on public.checklists(employee_id, kind, item);
alter table public.employees add column registration_step integer
  check (registration_step between 0 and 5);
alter table public.employee_history add column recorded_at timestamptz not null default now();

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed',
  'roster_lifecycle','roster_registration','roster_lifecycle_failed'
));

create function public.read_staff_employment(p_actor uuid, p_employee uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_users where id = p_actor and role = 'hr' and is_active) then
    raise exception 'HR membership required' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'step', e.registration_step,
      'tasks', coalesce((select jsonb_agg(c.item order by c.item) from public.checklists c
        where c.employee_id = e.id and c.done
        and c.kind = case when e.status = 'Left' then 'Exit' else 'Onboarding' end), '[]'::jsonb),
      'history', coalesce((select jsonb_agg(to_jsonb(h)) from (
        select id, event, event_date::text as date, details, recorded_at
        from public.employee_history where employee_id = e.id
        order by event_date desc, recorded_at desc, id desc limit 100
      ) h), '[]'::jsonb)
    )
    from public.employees e where e.id = p_employee
  );
end $$;

create function public.save_staff_registration(
  p_actor uuid, p_version bigint, p_core jsonb, p_private jsonb, p_key_id text,
  p_confirm_duplicates boolean, p_manager uuid, p_step integer, p_confirm boolean, p_request text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.employees;
  target uuid;
  joined date := (p_core->>'date_of_joining')::date;
  dob date := (p_core->>'date_of_birth')::date;
  manager_name text;
begin
  lock table public.employees in share row exclusive mode;
  perform 1 from public.app_users where id = p_actor and role = 'hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode = '42501'; end if;
  if p_confirm is null or p_step is null or p_step not between 0 and 5
     or p_core->>'status' is distinct from 'Draft' then
    raise exception 'Invalid registration' using errcode = '22023';
  end if;
  if p_core->>'id' is not null then
    select * into strict prior from public.employees where id = (p_core->>'id')::uuid;
    if prior.status <> 'Draft' then raise exception 'Only drafts can be registered' using errcode = '22023'; end if;
  elsif exists (select 1 from public.employees where lower(btrim(employee_code)) = lower(btrim(p_core->>'employee_code'))) then
    raise exception 'Generated employee code already exists' using errcode = '40001';
  end if;
  if p_manager is not null then
    select full_name into manager_name from public.employees where id = p_manager and status = 'Active';
    if manager_name is null or p_manager = prior.id then
      raise exception 'Select an active manager' using errcode = '22023';
    end if;
  end if;
  if p_confirm and (p_manager is null or joined is null or dob is null
      or dob + interval '18 years' > least(joined, (now() at time zone 'Asia/Kolkata')::date)
      or p_private is null or not ((p_private->'statutory')->>'Aadhaar' is not null
        and (p_private->'pay')->>'Annual CTC' is not null and (p_private->'bank')->>'Payment Mode' is not null)
      or exists (
        select 1 from unnest(array['full_name','gender','mobile','address','emergency_contact_name',
          'emergency_contact_phone','employment_type','designation','department','work_state']) as required(field)
        where nullif(btrim(p_core->>field), '') is null
      )) then
    raise exception 'Registration is incomplete or below minimum age' using errcode = '22023';
  end if;

  p_core := p_core || jsonb_build_object('manager_label', manager_name);
  if p_private is null then
    perform public.save_staff_roster(p_actor, p_version, 'roster_import', jsonb_build_array(p_core), p_request);
  else
    perform public.save_staff_master(p_actor, p_version, jsonb_build_array(p_core), jsonb_build_array(p_private),
      p_key_id, p_confirm_duplicates, p_request);
  end if;
  select id into strict target from public.employees where employee_code = p_core->>'employee_code';
  update public.employees set manager_id = p_manager, registration_step = case when p_confirm then null else p_step end,
    status = case when p_confirm then 'Active' else 'Draft' end where id = target;
  if p_confirm and exists (
    with recursive chain(id, manager_id, trail, cycle) as (
      select e.id, e.manager_id, array[e.id], false from public.employees e where e.id = target
      union all select e.id, e.manager_id, c.trail || e.id, e.id = any(c.trail)
      from chain c join public.employees e on e.id = c.manager_id where not c.cycle
    ) select 1 from chain where cycle
  ) then raise exception 'Circular reporting' using errcode = '23514'; end if;
  insert into public.employee_history(employee_id, event, details)
    values (target, case when p_confirm then 'Registered' else 'Draft saved' end,
      jsonb_build_object('actor_id', p_actor, 'request_id', p_request));
  insert into public.logs(type, user_id, request_id, module, message, event_code)
    values ('activity', p_actor, p_request, 'roster', 'roster_registration', 'roster_registration');
  return target;
end $$;

create function public.save_staff_employment(
  p_actor uuid, p_version bigint, p_employee uuid, p_kind text, p_values jsonb, p_manager uuid, p_request text
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  prior public.employees;
  changed public.employees;
  day_india date := (now() at time zone 'Asia/Kolkata')::date;
  effective date;
  manager_name text;
  reason text := nullif(btrim(p_values->>'Reason'), '');
  remarks text := nullif(btrim(p_values->>'Remarks'), '');
  task_name text := p_values->>'item';
  checklist text;
  affected uuid[];
begin
  lock table public.employees in share row exclusive mode;
  perform 1 from public.app_users where id = p_actor and role = 'hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode = '42501'; end if;
  if p_version is distinct from (select version from public.roster_version) then
    raise exception 'Roster changed' using errcode = '40001';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or p_kind is null
     or p_kind not in ('Transfer','Promotion','Remove employee','Rehire','Checklist')
     or exists (select 1 from jsonb_each_text(p_values) as f(k,v) where length(v) > 500) then
    raise exception 'Invalid employment change' using errcode = '22023';
  end if;
  select * into strict prior from public.employees where id = p_employee;
  if prior.status = 'Draft' or (p_kind not in ('Checklist','Rehire') and prior.status <> 'Active')
     or (p_kind = 'Rehire' and prior.status <> 'Left') then
    raise exception 'Invalid employee status' using errcode = '22023';
  end if;

  if p_kind = 'Checklist' then
    checklist := case when prior.status = 'Left' then 'Exit' else 'Onboarding' end;
    if not coalesce(task_name = any(case when checklist = 'Exit' then array[
      'Collect company property','Disable workplace access','Complete handover','Review final settlement','Issue service documents'
    ] else array[
      'Verify identity documents','Collect signed contract','Confirm payment details','Issue ID and equipment','Complete induction'
    ] end), false) or jsonb_typeof(p_values->'done') is distinct from 'boolean' then
      raise exception 'Invalid checklist item' using errcode = '22023';
    end if;
    insert into public.checklists(employee_id, kind, item, done)
      values (p_employee, checklist, task_name, (p_values->>'done')::boolean)
      on conflict (employee_id,kind,item) do update set done = excluded.done;
    update public.roster_version set version = version + 1;
    insert into public.employee_history(employee_id, event, event_date, details)
      values (p_employee, 'Checklist updated', day_india,
        jsonb_build_object('item',task_name,'done',p_values->'done','actor_id',p_actor));
  else
    effective := (p_values->>'Date')::date;
    if effective is null or effective > day_india or
       (p_kind <> 'Rehire' and effective < prior.date_of_joining) or
       (p_kind = 'Rehire' and (prior.date_of_leaving is null or effective <= prior.date_of_leaving)) then
      raise exception 'Invalid effective date' using errcode = '22023';
    end if;
    if p_manager is not null then
      select full_name into manager_name from public.employees where id = p_manager and status = 'Active';
      if manager_name is null or p_manager = p_employee then
        raise exception 'Select an active replacement manager' using errcode = '22023';
      end if;
    end if;
    affected := array[p_employee];
    if p_kind = 'Remove employee' then
      if reason is null or (p_manager is null and exists (
        select 1 from public.employees where manager_id = p_employee and status = 'Active'
      )) then raise exception 'Reason and direct report reassignment required' using errcode = '22023'; end if;
      affected := affected || array(select id from public.employees where manager_id = p_employee and status = 'Active');
      insert into public.employee_history(employee_id, event, event_date, details)
        select id, 'Manager reassigned', effective, jsonb_build_object(
          'previous_manager',p_employee,'manager',p_manager,'manager_name',manager_name,'actor_id',p_actor)
        from public.employees where manager_id = p_employee and status = 'Active';
      update public.employees set manager_label = manager_name, manager_id = p_manager
        where manager_id = p_employee and status = 'Active';
      update public.employees set status = 'Left', manager_id = null, date_of_leaving = effective,
        reason_for_leaving = reason where id = p_employee returning * into changed;
      update public.checklists set done = false where employee_id = p_employee and kind = 'Exit';
    else
      update public.employees set
        designation = coalesce(nullif(btrim(p_values->>'Designation'),''), prior.designation),
        grade = coalesce(nullif(btrim(p_values->>'Grade'),''), prior.grade),
        department = coalesce(nullif(btrim(p_values->>'Department'),''), prior.department),
        work_state = coalesce(nullif(btrim(p_values->>'Work Location'),''), prior.work_state),
        manager_label = case when manager_id is distinct from p_manager or p_kind = 'Rehire' then manager_name else manager_label end,
        manager_id = p_manager, status = 'Active',
        date_of_joining = case when p_kind = 'Rehire' then effective else date_of_joining end,
        confirmation_date = case when p_kind = 'Rehire' then null else confirmation_date end,
        date_of_leaving = null, reason_for_leaving = null
      where id = p_employee returning * into changed;
      if p_kind = 'Rehire' then
        update public.checklists set done = false where employee_id = p_employee and kind = 'Onboarding';
      elsif p_kind = 'Promotion' and (changed.designation, changed.grade) is not distinct from (prior.designation, prior.grade) then
        raise exception 'Change designation or grade' using errcode = '22023';
      elsif p_kind = 'Transfer' and (changed.department, changed.work_state, changed.manager_id)
        is not distinct from (prior.department, prior.work_state, prior.manager_id) then
        raise exception 'Change department, location, or manager' using errcode = '22023';
      end if;
    end if;

    if exists (with recursive chain(id, manager_id, trail, cycle) as (
      select e.id, e.manager_id, array[e.id], false from public.employees e where e.id = any(affected)
      union all select e.id, e.manager_id, c.trail || e.id, e.id = any(c.trail)
      from chain c join public.employees e on e.id = c.manager_id where not c.cycle
    ) select 1 from chain where cycle) then
      raise exception 'Circular reporting' using errcode = '23514';
    end if;

    insert into public.employee_history(employee_id, event, event_date, details)
      values (p_employee, case when p_kind = 'Remove employee' then 'Separated' else p_kind end, effective,
        jsonb_build_object('actor_id',p_actor,'request_id',p_request,'remarks',remarks,
          'previous_joining',prior.date_of_joining,'previous_leaving',prior.date_of_leaving,
          'previous_designation',prior.designation,'designation',changed.designation,
          'previous_department',prior.department,'department',changed.department,
          'previous_location',prior.work_state,'location',changed.work_state,
          'previous_grade',prior.grade,'grade',changed.grade,
          'previous_manager',prior.manager_id,'manager',changed.manager_id,'manager_name',manager_name,
          'reason',reason));
  end if;
  insert into public.logs(type, user_id, request_id, module, message, event_code)
    values ('activity', p_actor, p_request, 'roster', 'roster_lifecycle', 'roster_lifecycle');
end $$;

revoke all on function public.read_staff_employment(uuid,uuid),
  public.save_staff_registration(uuid,bigint,jsonb,jsonb,text,boolean,uuid,integer,boolean,text),
  public.save_staff_employment(uuid,bigint,uuid,text,jsonb,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_staff_employment(uuid,uuid),
  public.save_staff_registration(uuid,bigint,jsonb,jsonb,text,boolean,uuid,integer,boolean,text),
  public.save_staff_employment(uuid,bigint,uuid,text,jsonb,uuid,text) to service_role;

commit;
