begin;

-- Resolve any pre-existing case/spacing collisions before applying this migration.
create unique index employees_import_code_unique
  on public.employees (lower(btrim(employee_code)));
alter table public.employees add column import_generated_code boolean not null default false;

create table public.roster_version (
  singleton boolean primary key default true check (singleton),
  version bigint not null default 0
);
insert into public.roster_version default values;
alter table public.roster_version enable row level security;
revoke all on public.roster_version from public, anon, authenticated, service_role;

create function public.bump_roster_version() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.roster_version set version = version + 1;
  return null;
end $$;
revoke all on function public.bump_roster_version() from public, anon, authenticated, service_role;
create trigger increment_roster_version after insert or update or delete on public.employees
  for each statement execute function public.bump_roster_version();

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed'
));

create function public.read_staff_roster(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_users where id = p_actor and role = 'hr' and is_active) then
    raise exception 'HR membership required' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('version', v.version::text, 'rows', coalesce((
      select jsonb_agg(to_jsonb(e)) from (
        select id, employee_code, full_name, designation, department, work_state, manager_label,
               manager_id, employment_type, status, date_of_joining, confirmation_date, grade,
               cost_center, date_of_leaving, date_of_birth, gender, marital_status,
               father_or_spouse_name, mobile, email, address, emergency_contact_name,
               emergency_contact_phone, reason_for_leaving, import_generated_code
        from public.employees order by employee_code, id limit 1001
      ) e
    ), '[]'::jsonb))
    from public.roster_version v
  );
end $$;

create function public.save_staff_roster(
  p_actor uuid, p_version bigint, p_kind text, p_changes jsonb, p_request text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  old_row public.employees;
  next_row public.employees;
begin
  -- Serialize roster writes and recheck the actor and version in this transaction.
  lock table public.employees in share row exclusive mode;
  perform 1 from public.app_users where id = p_actor and role = 'hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode = '42501'; end if;
  if p_version is distinct from (select version from public.roster_version) then
    raise exception 'Roster changed' using errcode = '40001';
  end if;
  if p_kind is null or p_kind not in ('roster_import','roster_mapping')
     or jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes) not between 1 and 250 then
    raise exception 'Invalid roster request' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_changes) loop
    if item->>'id' is not null then
      select * into strict old_row from public.employees where id = (item->>'id')::uuid;
    else
      old_row := null;
    end if;
    next_row := jsonb_populate_record(old_row, item);
    if p_kind = 'roster_import' then
      if btrim(coalesce(next_row.full_name,'')) = '' or btrim(coalesce(next_row.employee_code,'')) = '' then
        raise exception 'Name and code required' using errcode = '22023';
      end if;
      if old_row.id is null then
        insert into public.employees (
          employee_code, full_name, designation, department, work_state, manager_label,
          employment_type, status, date_of_joining, confirmation_date, grade, cost_center,
          date_of_leaving, reason_for_leaving, date_of_birth, gender, marital_status,
          father_or_spouse_name, mobile, email, address, emergency_contact_name,
          emergency_contact_phone, import_generated_code
        ) values (
          next_row.employee_code, next_row.full_name, next_row.designation, next_row.department,
          next_row.work_state, next_row.manager_label, next_row.employment_type, next_row.status,
          next_row.date_of_joining, next_row.confirmation_date, next_row.grade, next_row.cost_center,
          next_row.date_of_leaving, next_row.reason_for_leaving, next_row.date_of_birth, next_row.gender,
          next_row.marital_status, next_row.father_or_spouse_name, next_row.mobile, next_row.email,
          next_row.address, next_row.emergency_contact_name, next_row.emergency_contact_phone,
          next_row.import_generated_code
        );
      else
        update public.employees set
          full_name = next_row.full_name, designation = next_row.designation,
          department = next_row.department, work_state = next_row.work_state,
          manager_label = next_row.manager_label,
          manager_id = case when lower(btrim(old_row.manager_label)) is not distinct from lower(btrim(next_row.manager_label))
                            then old_row.manager_id else null end,
          employment_type = next_row.employment_type, date_of_joining = next_row.date_of_joining,
          confirmation_date = next_row.confirmation_date, grade = next_row.grade,
          cost_center = next_row.cost_center, date_of_birth = next_row.date_of_birth,
          gender = next_row.gender, marital_status = next_row.marital_status,
          father_or_spouse_name = next_row.father_or_spouse_name, mobile = next_row.mobile,
          email = next_row.email, address = next_row.address,
          emergency_contact_name = next_row.emergency_contact_name,
          emergency_contact_phone = next_row.emergency_contact_phone
        where id = old_row.id;
      end if;
    else
      if old_row.id is null or old_row.status <> 'Active' or not (item ? 'manager_id')
         or (next_row.manager_id is not null and not exists (
           select 1 from public.employees where id = next_row.manager_id and status = 'Active'
         )) then
        raise exception 'Use existing active employees for reporting links' using errcode = '22023';
      end if;
      update public.employees set manager_id = next_row.manager_id where id = old_row.id;
    end if;
  end loop;

  if p_kind = 'roster_mapping' and exists (
    with recursive walk(id, manager_id, path, cyclic) as (
      select e.id, e.manager_id, array[e.id], false
      from public.employees e
      where e.id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes))
      union all
      select e.id, e.manager_id, w.path || e.id, e.id = any(w.path)
      from walk w join public.employees e on e.id = w.manager_id where not w.cyclic
    )
    select 1 from walk where cyclic
  ) then
    raise exception 'Circular reporting' using errcode = '23514';
  end if;

  insert into public.logs(type, level, user_id, request_id, module, message, event_code)
    values ('activity', 'info', p_actor, p_request, 'roster', p_kind, p_kind);
end $$;

revoke all on function public.read_staff_roster(uuid),
  public.save_staff_roster(uuid,bigint,text,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.read_staff_roster(uuid),
  public.save_staff_roster(uuid,bigint,text,jsonb,text) to service_role;

commit;
