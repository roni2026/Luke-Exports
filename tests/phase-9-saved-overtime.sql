begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','O01','Fixture A','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000004','O02','Fixture B','Active','2020-01-01');
do $$ begin
  if not (select relrowsecurity from pg_class where oid='public.staff_overtime'::regclass)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) r
      where has_table_privilege(r,'public.staff_overtime','SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.read_staff_overtime(uuid,date)','EXECUTE')
    or has_function_privilege('anon','public.save_staff_overtime(uuid,uuid,date,uuid,uuid,text,jsonb)','EXECUTE') then
    raise exception 'Overtime access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  other uuid := '00000000-0000-4000-8000-000000000004';
  zero uuid := '00000000-0000-0000-0000-000000000000';
  day date := '2024-11-14';
  month date := '2024-11-01';
  batch uuid := gen_random_uuid();
  req uuid := gen_random_uuid();
  ver uuid;
  ov_rev uuid;
  month_rev uuid;
  input jsonb := '{"start":"16:30","end":"18:15","reason":"Private fixture reason"}';
  attendance jsonb := jsonb_build_object('employee_id',emp,'status','Present','clock_in','09:00','clock_out','19:00','remarks','');
  outcome jsonb;
begin
  begin
    perform public.read_staff_overtime(dev,day);
    raise exception 'Dev overtime read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_overtime(dev,emp,day,zero,zero,'save',input);
    raise exception 'Dev overtime write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_overtime(hr,emp,day,zero,zero,'save',input);
    raise exception 'Overtime without attendance accepted';
  exception when sqlstate 'P9001' then null; end;
  perform public.save_staff_attendance(hr,day,zero,batch,'workbook',jsonb_build_array(attendance,
    jsonb_build_object('employee_id',other,'status','Present','clock_in','','clock_out','','remarks','')));
  ver := (public.read_staff_overtime(hr,day)->>'day_revision')::uuid;
  month_rev := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  begin
    perform public.save_staff_overtime(hr,other,day,ver,zero,'save',input);
    raise exception 'Overtime without paired clocks accepted';
  exception when sqlstate 'P9001' then null; end;
  begin
    perform public.save_staff_overtime(hr,emp,day,ver,zero,'save',input || '{"end":"20:00"}');
    raise exception 'Interval outside punch times accepted';
  exception when sqlstate 'P9002' then null; end;
  begin
    perform public.save_staff_overtime(hr,emp,day,zero,zero,'save',input);
    raise exception 'Stale attendance revision accepted';
  exception when serialization_failure then null; end;
  perform public.save_staff_overtime(hr,emp,day,ver,zero,'save',input);
  outcome := public.read_staff_overtime(hr,day);
  ov_rev := (outcome->'people'->0->>'revision')::uuid;
  if outcome->'people'->0->'entry'->>'minutes' is distinct from '105'
    or outcome->'month_days'->0->>'minutes' is distinct from '105' then
    raise exception 'Overtime minutes or month rollup incorrect';
  end if;
  begin
    perform public.close_staff_attendance_month(hr,month,month_rev,'Approved');
    raise exception 'Overtime change did not stale the month review';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_overtime(hr,emp,day,ver,zero,'save',input);
    raise exception 'Duplicate or stale overtime save accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_attendance(hr,day,ver,gen_random_uuid(),'manual',
      jsonb_build_array(attendance || '{"clock_out":"16:00"}'));
    raise exception 'Attendance change invalidated saved overtime';
  exception when sqlstate 'P9003' then null; end;
  begin
    perform public.save_staff_attendance(hr,day,ver,batch,'undo','[]');
    raise exception 'Attendance undo removed supporting attendance';
  exception when sqlstate 'P9003' then null; end;
  perform public.save_staff_leave(hr,emp,'credit',jsonb_build_object('id',gen_random_uuid(),'code','CL','from',day,'days',1,'reason','Fixture credit'));
  perform public.save_staff_leave(hr,emp,'request',jsonb_build_object('id',req,'code','CL','from',day,'to',day,'reason','Fixture request'));
  begin
    perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Pending','status','Approved'));
    raise exception 'Approved leave overlapped saved overtime';
  exception when sqlstate 'P9004' then null; end;
  if public.read_staff_attendance(hr,day)->'people'->0->'entry'->>'clock_out' is distinct from '19:00'
    or public.read_staff_leave(hr,emp,2024)->'requests'->0->>'status' is distinct from 'Pending' then
    raise exception 'Rejected change had side effects';
  end if;
  perform public.save_staff_overtime(hr,emp,day,ver,ov_rev,'remove','{}');
  outcome := public.read_staff_overtime(hr,day);
  if outcome->'people'->0->'entry' is distinct from 'null'::jsonb or outcome->'month_days' is distinct from '[]'::jsonb then
    raise exception 'Removed overtime remains in totals';
  end if;
  ov_rev := (outcome->'people'->0->>'revision')::uuid;
  perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Pending','status','Approved'));
  begin
    perform public.save_staff_overtime(hr,emp,day,ver,ov_rev,'save',input);
    raise exception 'Overtime allowed during approved leave';
  exception when sqlstate 'P9001' then null; end;
  perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Approved','status','Cancelled'));
  perform public.save_staff_overtime(hr,emp,day,ver,ov_rev,'save',input || '{"end":"18:00"}');
  outcome := public.read_staff_overtime(hr,day);
  ov_rev := (outcome->'people'->0->>'revision')::uuid;
  month_rev := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  perform public.close_staff_attendance_month(hr,month,month_rev,'Approved');
  begin
    perform public.save_staff_overtime(hr,emp,day,ver,ov_rev,'remove','{}');
    raise exception 'Closed month overtime removed';
  exception when sqlstate 'P6001' then null; end;
  if public.read_staff_overtime(hr,day)->>'month_status' is distinct from 'Approved'
    or public.read_staff_overtime(hr,day)->'month_days'->0->>'minutes' is distinct from '90' then
    raise exception 'Approval changed overtime values';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where module='overtime')<>3 or
    exists (select 1 from public.logs where module='overtime' and (message<>event_code or details is not null)) then
    raise exception 'Unexpected overtime audit contents or count';
  end if;
end $$;
rollback;
