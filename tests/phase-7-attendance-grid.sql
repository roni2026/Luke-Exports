begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','G01','Fixture A','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000004','G02','Fixture B','Active','2020-01-01');
insert into public.attendance(employee_id,work_date,status)
  values ('00000000-0000-4000-8000-000000000004','2024-11-04','Present');
do $$ begin
  if not (select relrowsecurity from pg_class where oid='public.staff_attendance_grid_imports'::regclass)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) as roles(r)
      where has_table_privilege(r,'public.staff_attendance_grid_imports','SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.review_staff_attendance_grid(uuid,date,uuid,jsonb)','execute')
    or has_function_privilege('anon','public.save_staff_attendance_grid(uuid,date,uuid,uuid,jsonb)','execute')
    or has_function_privilege('service_role','public.staff_grid_rows(date,jsonb)','execute') then
    raise exception 'Grid access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  other uuid := '00000000-0000-4000-8000-000000000004';
  batch uuid := '00000000-0000-4000-8000-000000000005';
  month date := '2024-11-01';
  zero uuid := '00000000-0000-0000-0000-000000000000';
  rev uuid;
  refreshed uuid;
  input_a jsonb := jsonb_build_object('employee_id',emp,'work_date','2024-11-01','status','Half day');
  input_b jsonb := jsonb_build_object('employee_id',other,'work_date','2024-11-02','status','Absent');
  legacy jsonb := input_b || '{"work_date":"2024-11-04"}';
  input jsonb := jsonb_build_array(input_a,input_b);
  result jsonb;
  day_record jsonb;
begin
  begin
    perform public.read_staff_attendance_grid(dev,month);
    raise exception 'Dev grid read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_attendance_grid(dev,month,zero,batch,input);
    raise exception 'Dev grid write accepted';
  exception when insufficient_privilege then null; end;
  perform public.save_staff_attendance(hr,month,zero,gen_random_uuid(),'manual',jsonb_build_array(
    jsonb_build_object('employee_id',emp,'status','Present','clock_in','09:00','clock_out','17:00','remarks','Private note')));
  rev := (public.read_staff_attendance_grid(hr,month)->>'revision')::uuid;
  result := public.review_staff_attendance_grid(hr,month,rev,jsonb_build_array(input_a || '{"status":"Absent"}',input_b,legacy));
  if result->0->>'problem' is distinct from 'clocks' or result->1->>'problem' is not null
    or result->2->>'problem' is distinct from 'legacy'
    or result->0 ? 'clock_in' or result->0 ? 'remarks' then raise exception 'Incorrect block review or exposed clock details'; end if;
  begin
    perform public.save_staff_attendance_grid(hr,month,rev,batch,jsonb_build_array(input_a,input_b,legacy));
    raise exception 'Partially blocked grid saved';
  exception when sqlstate 'P7001' then null; end;
  if public.read_staff_attendance(hr,'2024-11-02')->'people'->1->'entry' is distinct from 'null'::jsonb or
    (public.read_staff_attendance(hr,month)->'people'->0->'entry'->>'status') is distinct from 'Present' then
    raise exception 'Blocked save was not atomic';
  end if;
  begin
    perform public.review_staff_attendance_grid(hr,month,rev,jsonb_build_array(input_a,input_a));
    raise exception 'Duplicate cell accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_attendance_grid(hr,month,rev,batch,jsonb_build_array(input_a || '{"work_date":"2024-12-01"}'));
    raise exception 'Date outside month accepted';
  exception when invalid_parameter_value then null; end;
  result := public.save_staff_attendance_grid(hr,month,rev,batch,input);
  if result is distinct from '{"days":2,"cells":2}'::jsonb
    or public.save_staff_attendance_grid(hr,month,rev,batch,input) is distinct from result then
    raise exception 'Grid save or retry failed';
  end if;
  begin
    perform public.save_staff_attendance_grid(hr,month,rev,batch,jsonb_build_array(input_b));
    raise exception 'Retry accepted different input';
  exception when serialization_failure then null; end;
  day_record := public.read_staff_attendance(hr,month);
  if day_record->'people'->0->'entry' is distinct from
    (input_a-'work_date' || '{"clock_in":"09:00","clock_out":"17:00","remarks":"Private note"}'::jsonb)
    or public.read_staff_attendance(hr,'2024-11-02')->'people'->1->'entry'->>'status' is distinct from 'Absent' then
    raise exception 'Grid did not preserve times and remarks or save both days';
  end if;
  begin
    perform public.save_staff_attendance_grid(hr,month,rev,gen_random_uuid(),input);
    raise exception 'Stale save accepted';
  exception when serialization_failure then null; end;
  refreshed := (public.read_staff_attendance_grid(hr,month)->>'revision')::uuid;
  if public.save_staff_attendance_grid(hr,month,refreshed,gen_random_uuid(),input) is distinct from '{"days":0,"cells":0}'::jsonb
    or public.read_staff_attendance(hr,month)->'latest' is distinct from day_record->'latest' then
    raise exception 'Identical grid displaced undo';
  end if;
  perform public.save_staff_attendance(hr,month,(day_record->>'revision')::uuid,
    (day_record->'latest'->>'id')::uuid,'undo','[]');
  if public.read_staff_attendance(hr,month)->'people'->0->'entry'->>'status' is distinct from 'Present'
    or public.read_staff_attendance(hr,'2024-11-02')->'people'->1->'entry'->>'status' is distinct from 'Absent' then
    raise exception 'Undo did not restore just the selected day';
  end if;
  -- Use a separate month with no legacy data for closeout.
  month := '2024-10-01';
  perform public.save_staff_attendance(hr,month,zero,gen_random_uuid(),'manual',jsonb_build_array(
    jsonb_build_object('employee_id',emp,'status','Present','clock_in','','clock_out','','remarks','')));
  refreshed := (public.read_staff_attendance_grid(hr,month)->>'revision')::uuid;
  perform public.close_staff_attendance_month(hr,month,refreshed,'Approved');
  begin
    perform public.save_staff_attendance_grid(hr,month,refreshed,gen_random_uuid(),
      jsonb_build_array(input_a || '{"work_date":"2024-10-01"}'));
    raise exception 'Closed month accepted grid import';
  exception when sqlstate 'P6001' then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where event_code='attendance_batch_saved')<>4
    or exists (select 1 from public.logs where module='attendance' and (message<>event_code or details is not null)) then
    raise exception 'Unexpected audit entries';
  end if;
end $$;
rollback;
