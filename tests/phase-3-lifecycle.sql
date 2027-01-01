begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id, full_name, role) values
  ('00000000-0000-4000-8000-000000000001', 'Fixture HR', 'hr'),
  ('00000000-0000-4000-8000-000000000002', 'Fixture Dev', 'dev');
insert into public.employees(id, employee_code, full_name, date_of_joining, designation) values
  ('00000000-0000-4000-8000-000000000011', 'TEST11', 'Fixture Manager', '2020-01-01', 'Supervisor'),
  ('00000000-0000-4000-8000-000000000012', 'TEST12', 'Fixture Replacement', '2020-01-01', 'Lead');

set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  manager uuid := '00000000-0000-4000-8000-000000000011';
  replacement uuid := '00000000-0000-4000-8000-000000000012';
  staff uuid;
  version bigint := (public.read_staff_roster(hr)->>'version')::bigint;
  core jsonb;
  row_enc jsonb;
  envelope text := 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB.CCCCCCCCCC';
begin
  staff := public.save_staff_registration(hr, version,
    '{"employee_code":"TEST13","status":"Draft","full_name":"Fixture Hire","import_generated_code":false}',
    null, null, false, manager, 1, false, 'fixture-draft');
  if public.read_staff_employment(hr, staff)->>'step' <> '1' then raise exception 'Draft step was not saved'; end if;

  version := (public.read_staff_roster(hr)->>'version')::bigint;
  begin
    perform public.save_staff_registration(hr, version, jsonb_build_object('id',staff,'status','Draft'),
      null, null, false, manager, 5, true, 'incomplete');
    raise exception 'Incomplete registration succeeded';
  exception when invalid_parameter_value then null;
  end;
  core := jsonb_build_object('id',staff,'employee_code','TEST13','status','Draft','full_name','Fixture Hire',
    'date_of_birth','1993-02-01','date_of_joining','2021-02-01','gender','Other','mobile','9000000000','address','Fixture Address',
    'emergency_contact_name','Fixture Contact','emergency_contact_phone','9000000001','employment_type','Permanent',
    'designation','Technician','department','Engineering','work_state','Tamil Nadu');
  row_enc := jsonb_build_object('employee_code','TEST13','statutory',jsonb_build_object('Aadhaar',envelope),
    'bank',jsonb_build_object('Payment Mode',envelope),'pay',jsonb_build_object('Annual CTC',envelope),
    'effective','2021-02-01','tags','{}'::jsonb);
  begin
    perform public.save_staff_registration(hr, version,
      core || '{"date_of_birth":"2012-01-01"}'::jsonb, row_enc, repeat('a',64), false, manager, 5, true, 'underage');
    raise exception 'Underage registration was accepted';
  exception when invalid_parameter_value then null;
  end;
  if public.save_staff_registration(hr, version, core, row_enc, repeat('a',64), false, manager, 5, true, 'fixture-register') <> staff then
    raise exception 'Registration must use the same record';
  end if;
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  perform public.save_staff_employment(hr, version, staff, 'Checklist',
    '{"item":"Complete induction","done":true}', null, 'fixture-checklist');
  if not (public.read_staff_employment(hr,staff)->'tasks' ? 'Complete induction') then raise exception 'Checklist did not persist'; end if;
  begin
    perform public.save_staff_employment(hr, version, staff, 'Checklist',
      '{"item":"Complete induction","done":false}', null, 'fixture-stale');
    raise exception 'A stale checklist write was accepted';
  exception when serialization_failure then null;
  end;

  version := (public.read_staff_roster(hr)->>'version')::bigint;
  begin
    perform public.save_staff_employment(dev, version, staff, 'Promotion',
      '{"Date":"2022-01-01","Designation":"Denied"}', manager, 'fixture-dev');
    raise exception 'Dev lifecycle write succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_staff_employment(hr, version, manager, 'Remove employee',
      '{"Date":"2022-04-01","Reason":"Fixture"}', staff, 'fixture-cycle');
    raise exception 'Invalid reassignment succeeded';
  exception when check_violation then null;
  end;
  perform public.save_staff_employment(hr, version, staff, 'Promotion',
    '{"Date":"2022-02-01","Grade":"G2","Designation":"Senior Technician"}', manager, 'fixture-promotion');
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  perform public.save_staff_employment(hr, version, staff, 'Transfer',
    '{"Date":"2022-03-01","Department":"Production"}', manager, 'fixture-transfer');
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  perform public.save_staff_employment(hr, version, manager, 'Remove employee',
    '{"Date":"2022-04-01","Reason":"Fixture","Remarks":"Test only"}', replacement, 'fixture-exit');
  if (public.read_staff_roster(hr)->'rows'->0->>'status') <> 'Left'
     or (public.read_staff_roster(hr)->'rows'->2->>'manager_id')::uuid <> replacement then
    raise exception 'Separation did not preserve and reassign the records';
  end if;
  version := (public.read_staff_roster(hr)->>'version')::bigint;
  perform public.save_staff_employment(hr, version, manager, 'Rehire',
    '{"Date":"2022-05-01"}', replacement, 'fixture-rehire');
  if not exists (select 1 from jsonb_array_elements(public.read_staff_employment(hr,manager)->'history')
      where value->>'event' = 'Rehire' and value->'details'->>'previous_leaving' = '2022-04-01') then
    raise exception 'Rehire did not retain previous service history';
  end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('authenticated', 'public.read_staff_employment(uuid,uuid)', 'EXECUTE')
     or has_table_privilege('authenticated', 'public.employees', 'DELETE')
     or exists (select 1 from public.logs where details is not null or message like '%Fixture%')
     or (select count(*) from public.employees) <> 3 then raise exception 'Unsafe lifecycle access or logs'; end if;
end $$;
rollback;
