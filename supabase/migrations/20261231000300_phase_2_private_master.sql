begin;

-- Do not rewrite the baseline statutory, bank or salary rows. New imports use
-- dedicated encrypted storage until legacy formats are reviewed and migrated.
create table public.staff_master_private (
  employee_id uuid primary key references public.employees(id),
  statutory_enc jsonb not null default '{}',
  bank_enc jsonb not null default '{}',
  duplicate_tags jsonb not null default '{}'
);
create index staff_master_duplicate_tags on public.staff_master_private using gin (duplicate_tags jsonb_path_ops);

create table public.staff_master_pay_history (
  employee_id uuid not null references public.employees(id),
  effective_date date not null,
  fields_enc jsonb not null,
  primary key (employee_id, effective_date)
);

create table public.staff_master_key (
  singleton boolean primary key default true check (singleton),
  key_id text not null check (key_id ~ '^[0-9a-f]{64}$')
);

alter table public.staff_master_private enable row level security;
alter table public.staff_master_pay_history enable row level security;
alter table public.staff_master_key enable row level security;
revoke all on public.staff_master_private, public.staff_master_pay_history, public.staff_master_key
  from public, anon, authenticated, service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed'
));

create function public.read_staff_master_private(p_actor uuid, p_employee uuid, p_request text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  perform 1 from public.app_users where id = p_actor and role = 'hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode = '42501'; end if;
  select jsonb_build_object(
    'code', e.employee_code,
    'statutory', coalesce(s.statutory_enc, '{}'::jsonb),
    'bank', coalesce(s.bank_enc, '{}'::jsonb),
    'key_id', (select key_id from public.staff_master_key),
    'legacy', exists (select 1 from public.statutory_ids where employee_id = e.id)
           or exists (select 1 from public.bank_details where employee_id = e.id)
           or exists (select 1 from public.salary_structures where employee_id = e.id),
    'pay', coalesce((
      select jsonb_agg(to_jsonb(p)) from (
        select effective_date::text as effective, fields_enc
        from public.staff_master_pay_history where employee_id = e.id
        order by effective_date desc limit 100
      ) p
    ), '[]'::jsonb)
  ) into result
  from public.employees e left join public.staff_master_private s on s.employee_id = e.id
  where e.id = p_employee;
  if result is not null then
    insert into public.logs(type, level, user_id, request_id, module, message, event_code)
      values ('activity', 'info', p_actor, p_request, 'roster', 'roster_private_view', 'roster_private_view');
  end if;
  return result;
end $$;

create function public.save_staff_master(
  p_actor uuid, p_version bigint, p_core jsonb, p_private jsonb, p_key_id text,
  p_confirm_duplicates boolean, p_request text
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  target uuid;
  section jsonb;
  tags jsonb;
  tag_name text;
  tag_val text;
begin
  lock table public.employees in share row exclusive mode;
  if jsonb_typeof(p_private) is distinct from 'array' or jsonb_array_length(p_private) not between 1 and 250
     or p_key_id is null or p_key_id !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid encrypted import' using errcode = '22023';
  end if;
  -- The core function rechecks the active HR membership and version, and
  -- appends the audit event. Any error below rolls back both core and audit.
  perform public.save_staff_roster(p_actor, p_version, 'roster_import', p_core, p_request);
  insert into public.staff_master_key(key_id) values (p_key_id) on conflict (singleton) do nothing;
  if p_key_id is distinct from (select key_id from public.staff_master_key) then
    raise exception 'Encryption key does not match this roster' using errcode = 'P0004';
  end if;
  for item in select value from jsonb_array_elements(p_private) loop
    select id into strict target from public.employees where employee_code = item->>'employee_code';
    foreach section in array array[item->'statutory', item->'bank', item->'pay'] loop
      if jsonb_typeof(section) is distinct from 'object' then
        raise exception 'Invalid protected section' using errcode = '22023';
      end if;
      if exists (select 1 from jsonb_each_text(section) as f(k,v) where v is not null and
                  v !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$') then
        raise exception 'Expected protected fields only' using errcode = '22023';
      end if;
    end loop;
    tags := item->'tags';
    if jsonb_typeof(tags) is distinct from 'object' or exists (
      select 1 from jsonb_each_text(tags) as f(k,v)
      where k not in ('PAN','Aadhaar','UAN','Account Number') or (v is not null and v !~ '^[0-9a-f]{64}$')
    ) then
      raise exception 'Invalid duplicate index input' using errcode = '22023';
    end if;
    if ((item->'statutory' <> '{}'::jsonb) and exists (select 1 from public.statutory_ids where employee_id = target))
       or ((item->'bank' <> '{}'::jsonb) and exists (select 1 from public.bank_details where employee_id = target))
       or ((item->'pay' <> '{}'::jsonb) and exists (select 1 from public.salary_structures where employee_id = target)) then
      raise exception 'Legacy private records require review' using errcode = 'P0003';
    end if;
    for tag_name, tag_val in select key, value from jsonb_each_text(tags) where value is not null loop
      if item->>'unkeyed' = 'true' and tag_name <> 'Account Number' and exists (
        select 1 from public.staff_master_private
        where employee_id = target and duplicate_tags->>tag_name is not null and duplicate_tags->>tag_name <> tag_val
      ) then
        raise exception 'Confirm existing identity with explicit employee code' using errcode = 'P0005';
      end if;
      if p_confirm_duplicates is not true and exists (
        select 1 from public.staff_master_private
        where employee_id <> target and duplicate_tags @> jsonb_build_object(tag_name, tag_val)
      ) then
        raise exception 'Duplicate saved data requires confirmation' using errcode = 'P0002';
      end if;
    end loop;
    if item->'statutory' <> '{}'::jsonb or item->'bank' <> '{}'::jsonb then
      insert into public.staff_master_private as s(employee_id, statutory_enc, bank_enc, duplicate_tags)
        values (target, item->'statutory', item->'bank', tags)
      on conflict (employee_id) do update set
        statutory_enc = s.statutory_enc || excluded.statutory_enc,
        bank_enc = s.bank_enc || excluded.bank_enc,
        duplicate_tags = jsonb_strip_nulls(s.duplicate_tags || excluded.duplicate_tags);
    end if;
    if item->'pay' <> '{}'::jsonb then
      insert into public.staff_master_pay_history as p(employee_id, effective_date, fields_enc)
        values (target, (item->>'effective')::date, item->'pay')
      on conflict (employee_id, effective_date) do update set fields_enc = p.fields_enc || excluded.fields_enc;
    end if;
  end loop;
end $$;

revoke all on function public.read_staff_master_private(uuid,uuid,text),
  public.save_staff_master(uuid,bigint,jsonb,jsonb,text,boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_staff_master_private(uuid,uuid,text),
  public.save_staff_master(uuid,bigint,jsonb,jsonb,text,boolean,text) to service_role;

commit;
