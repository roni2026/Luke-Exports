begin;
insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id, full_name, role) values
  ('00000000-0000-4000-8000-000000000001', 'Fixture HR', 'hr'),
  ('00000000-0000-4000-8000-000000000002', 'Fixture Dev', 'dev');

set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  a uuid;
  b uuid;
  version bigint := (public.read_staff_roster(hr)->>'version')::bigint;
  rows jsonb;
begin
  begin
    perform public.read_staff_roster(dev);
    raise exception 'Dev must not read staff through the server';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_staff_roster(dev, version, 'roster_import',
      '[{"employee_code":"TEST000","full_name":"Denied","status":"Active","import_generated_code":false}]', 'denied');
    raise exception 'Dev must not save staff through the server';
  exception when insufficient_privilege then null;
  end;
  perform public.save_staff_roster(hr, version, 'roster_import',
    '[{"employee_code":"TEST001","full_name":"Test Manager","status":"Active","import_generated_code":false},
      {"employee_code":"TEST002","full_name":"Test Staff","status":"Active","import_generated_code":true}]', 'import-1');
  rows := public.read_staff_roster(hr)->'rows';
  a := (rows->0->>'id')::uuid;
  b := (rows->1->>'id')::uuid;
  if a is null or b is null or jsonb_array_length(rows) <> 2 then raise exception 'Import readback failed'; end if;
  begin
    perform public.save_staff_roster(hr, version, 'roster_mapping',
      jsonb_build_array(jsonb_build_object('id', b, 'manager_id', a)), 'stale');
    raise exception 'A stale roster save succeeded';
  exception when serialization_failure then null;
  end;
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  begin
    perform public.save_staff_roster(hr, version, 'roster_mapping',
      jsonb_build_array(jsonb_build_object('id', b, 'manager_id', a), jsonb_build_object('id', a, 'manager_id', b)), 'cycle');
    raise exception 'Reporting cycle accepted';
  exception when check_violation then null;
  end;
  if (public.read_staff_roster(hr)->>'version')::bigint <> version then raise exception 'Cycle did not roll back'; end if;
  perform public.save_staff_roster(hr, version, 'roster_mapping',
    jsonb_build_array(jsonb_build_object('id', b, 'manager_id', a)), 'mapping-1');
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  perform public.save_staff_roster(hr, version, 'roster_import',
    jsonb_build_array(jsonb_build_object('id', b, 'full_name', 'Updated Staff')), 'import-2');
  rows := public.read_staff_roster(hr)->'rows';
  if jsonb_array_length(rows) <> 2 or rows->1->>'full_name' <> 'Updated Staff'
    or (rows->1->>'manager_id')::uuid is distinct from a then
    raise exception 'Re-import must preserve the existing link and avoid duplication';
  end if;
end $$;
reset role;

do $$ begin
  if has_function_privilege('authenticated', 'public.read_staff_roster(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.save_staff_roster(uuid,bigint,text,jsonb,text)', 'EXECUTE')
     or (select count(*) from public.logs where event_code in ('roster_import','roster_mapping')) <> 3 then
    raise exception 'Unsafe grants or incorrect atomic audit count';
  end if;
end $$;
rollback;
