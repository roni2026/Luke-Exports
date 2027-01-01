begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','A01','Fixture A','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000004','A02','Fixture B','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000005','A03','Fixture Legacy','Active','2020-01-01');
insert into public.attendance(employee_id,work_date,status)
values ('00000000-0000-4000-8000-000000000005','2024-11-30','Present');
do $$ begin
  if exists (select 1 from pg_class where oid in ('public.staff_attendance_days'::regclass,
    'public.staff_attendance_entries'::regclass,'public.staff_attendance_batches'::regclass) and not relrowsecurity)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) as roles(r)
      cross join unnest(array['staff_attendance_days','staff_attendance_entries','staff_attendance_batches']) as tables(t)
      where has_table_privilege(r,'public.' || t,'SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.save_staff_attendance(uuid,date,uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('anon','public.read_staff_attendance(uuid,date)','EXECUTE') then
    raise exception 'Attendance access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  second uuid := '00000000-0000-4000-8000-000000000004';
  legacy uuid := '00000000-0000-4000-8000-000000000005';
  batch_a uuid := '00000000-0000-4000-8000-000000000006';
  batch_b uuid := '00000000-0000-4000-8000-000000000007';
  other_batch uuid := '00000000-0000-4000-8000-000000000008';
  leave_req uuid := '00000000-0000-4000-8000-000000000009';
  day date := '2024-11-30';
  empty_version uuid := '00000000-0000-0000-0000-000000000000';
  revision uuid;
  record_a jsonb := jsonb_build_object('employee_id',emp,'status','Present','clock_in','09:00','clock_out','17:00','remarks','Private fixture');
  record_b jsonb := jsonb_build_object('employee_id',second,'status','Absent','clock_in','','clock_out','','remarks','');
  updated_a jsonb := record_a || '{"status":"Half day","clock_out":"13:00"}';
  snapshot jsonb;
begin
  begin
    perform public.read_staff_attendance(dev,day);
    raise exception 'Dev attendance read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_attendance(dev,day,empty_version,batch_a,'manual',jsonb_build_array(record_a));
    raise exception 'Dev attendance write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_attendance(hr,day,empty_version,batch_a,'workbook',jsonb_build_array(record_a,record_a));
    raise exception 'Duplicates accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_attendance(hr,day,empty_version,batch_a,'workbook',
      jsonb_build_array(record_a,record_b || '{"clock_out":"14:00"}'));
    raise exception 'Invalid clocks accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_staff_attendance(hr,day,empty_version,batch_a,'workbook',
      jsonb_build_array(record_a,record_b || jsonb_build_object('employee_id',legacy)));
    raise exception 'Legacy overwrite accepted';
  exception when sqlstate 'P5003' then null; end;
  if public.read_staff_attendance(hr,day)->'people'->0->'entry' is distinct from 'null'::jsonb then
    raise exception 'Batch failed but first employee was saved';
  end if;
  if public.save_staff_attendance(hr,day,empty_version,batch_a,'manual',jsonb_build_array(record_a)) <> 1
    or public.save_staff_attendance(hr,day,empty_version,batch_a,'manual',jsonb_build_array(record_a)) <> 1 then
    raise exception 'Save or retry failed';
  end if;
  revision := (public.read_staff_attendance(hr,day)->>'revision')::uuid;
  if public.save_staff_attendance(hr,day,revision,other_batch,'workbook',jsonb_build_array(record_a)) <> 0
    or public.read_staff_attendance(hr,day)->'latest'->>'id' is distinct from batch_a::text then
    raise exception 'Unchanged import displaced undo';
  end if;
  begin
    perform public.save_staff_attendance(hr,day,empty_version,batch_b,'workbook',jsonb_build_array(updated_a,record_b));
    raise exception 'Stale batch accepted';
  exception when serialization_failure then null; end;
  perform public.save_staff_attendance(hr,day,revision,batch_b,'workbook',jsonb_build_array(updated_a,record_b));
  snapshot := public.read_staff_attendance(hr,day);
  if snapshot->'people'->0->'entry' is distinct from updated_a or snapshot->'people'->1->'entry' is distinct from record_b then
    raise exception 'Batch not visible';
  end if;
  perform public.save_staff_leave(hr,emp,'credit',jsonb_build_object(
    'id',gen_random_uuid(),'code','CL','from',day,'days',1,'reason','Fixture'));
  perform public.save_staff_leave(hr,emp,'request',jsonb_build_object(
    'id',leave_req,'code','CL','from',day,'to',day,'reason','Fixture'));
  perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',leave_req,'expected','Pending','status','Approved'));
  revision := (snapshot->>'revision')::uuid;
  if public.read_staff_attendance(hr,day)->'people'->0->>'leave' is distinct from 'CL' then
    raise exception 'Approved leave not visible';
  end if;
  begin
    perform public.save_staff_attendance(hr,day,revision,other_batch,'manual',jsonb_build_array(record_a));
    raise exception 'Entry accepted during approved leave';
  exception when sqlstate 'P5002' then null; end;
  begin
    perform public.save_staff_attendance(hr,day,revision,batch_a,'undo','[]');
    raise exception 'Undo of earlier batch accepted';
  exception when serialization_failure then null; end;
  perform public.save_staff_attendance(hr,day,revision,batch_b,'undo','[]');
  perform public.save_staff_attendance(hr,day,revision,batch_b,'undo','[]');
  snapshot := public.read_staff_attendance(hr,day);
  if snapshot->'people'->0->'entry' is distinct from record_a
    or snapshot->'people'->0->>'leave' is distinct from 'CL'
    or snapshot->'people'->1->'entry' is distinct from 'null'::jsonb
    or snapshot->'latest' is distinct from 'null'::jsonb
    or snapshot->'people'->2->>'legacy' is distinct from 'true' then
    raise exception 'Undo did not restore only the batch entries';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where module='attendance') <> 3
    or exists (select 1 from public.logs where module='attendance' and (message<>event_code or details is not null)) then
    raise exception 'Attendance audit contents or count incorrect';
  end if;
end $$;
rollback;
