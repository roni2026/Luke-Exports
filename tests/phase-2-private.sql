begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id, full_name, role) values
  ('00000000-0000-4000-8000-000000000001', 'Fixture HR', 'hr'),
  ('00000000-0000-4000-8000-000000000002', 'Fixture Dev', 'dev');

-- Only the envelope shape is mocked here; Node tests check real encryption.
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  env text := 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB.CCCCCCCCCC';
  key_id text := repeat('a', 64);
  version bigint := (public.read_staff_roster(hr)->>'version')::bigint;
  core jsonb := '[{"employee_code":"TEST01","full_name":"Fixture One","status":"Active","import_generated_code":false}]';
  patch jsonb;
  profile jsonb;
  target uuid;
begin
  patch := jsonb_build_array(jsonb_build_object(
    'employee_code','TEST01','statutory',jsonb_build_object('PAN',env),'bank','{}'::jsonb,
    'tags',jsonb_build_object('PAN',repeat('b',64)),'pay',jsonb_build_object('Annual CTC',env),'effective','2026-01-01'));
  perform public.save_staff_master(hr, version, core, patch, key_id, false, 'fixture-save');
  target := (public.read_staff_roster(hr)->'rows'->0->>'id')::uuid;
  profile := public.read_staff_master_private(hr, target, 'fixture-view');
  if profile->'statutory'->>'PAN' is distinct from env or profile->'pay'->0->>'effective' <> '2026-01-01'
     or profile ? 'tags' then raise exception 'Protected readback failed'; end if;
  begin
    perform public.read_staff_master_private(dev, target, 'fixture-dev');
    raise exception 'Dev read was accepted';
  exception when insufficient_privilege then null;
  end;
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  core := '[{"employee_code":"TEST02","full_name":"Fixture Two","status":"Active","import_generated_code":false}]';
  patch := jsonb_set(patch, '{0,employee_code}', '"TEST02"');
  begin
    perform public.save_staff_master(hr, version, core, patch, key_id, false, 'fixture-duplicate');
    raise exception 'Duplicate should require confirmation';
  exception when sqlstate 'P0002' then null;
  end;
  if jsonb_array_length(public.read_staff_roster(hr)->'rows') <> 1 then raise exception 'Duplicate did not roll back core insert'; end if;
  begin
    perform public.save_staff_master(hr, version, core, patch, repeat('d', 64), true, 'fixture-key-mismatch');
    raise exception 'Wrong key should roll back';
  exception when sqlstate 'P0004' then null;
  end;
  perform public.save_staff_master(hr, version, core, patch, key_id, true, 'fixture-confirmed');
  if jsonb_array_length(public.read_staff_roster(hr)->'rows') <> 2 then raise exception 'Explicit duplicate approval failed'; end if;
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  core := jsonb_build_array(jsonb_build_object('id',target,'employee_code','TEST01','full_name','Fixture One'));
  patch := jsonb_set(jsonb_set(patch, '{0,employee_code}', '"TEST01"'), '{0,effective}', '"2026-02-01"');
  perform public.save_staff_master(hr, version, core, patch, key_id, true, 'fixture-new-pay-date');
  if jsonb_array_length(public.read_staff_master_private(hr, target, 'fixture-pay-history')->'pay') <> 2 then
    raise exception 'Effective-dated revisions not preserved';
  end if;
end $$;
reset role;

do $$ begin
  if has_table_privilege('authenticated', 'public.staff_master_private', 'SELECT')
     or has_table_privilege('service_role', 'public.staff_master_pay_history', 'SELECT')
     or has_function_privilege('authenticated', 'public.read_staff_master_private(uuid,uuid,text)', 'EXECUTE')
     or (select count(*) from public.logs where event_code = 'roster_import') <> 3
     or exists (select 1 from public.logs where details is not null or message like '%CCCC%') then
    raise exception 'Unsafe direct access or non-redacted audit output';
  end if;
end $$;
rollback;
