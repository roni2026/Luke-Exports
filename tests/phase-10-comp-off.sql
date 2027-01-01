begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','C01','Fixture A','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000004','C02','Fixture B','Active','2020-01-01');
insert into public.staff_shift_templates(id,name,starts_at,ends_at,weekly_off)
  values ('00000000-0000-4000-8000-000000000005','Fixture shift','09:00','17:00',array[0]);
insert into public.staff_shift_recurring(employee_id,starts_on,employment_start,shift_id)
  values ('00000000-0000-4000-8000-000000000003','2024-11-01','2020-01-01','00000000-0000-4000-8000-000000000005');
do $$ begin
  if not (select relrowsecurity from pg_class where oid='public.staff_comp_off'::regclass)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) r
      where has_table_privilege(r,'public.staff_comp_off','SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.read_staff_comp_off(uuid,date)','EXECUTE')
    or has_function_privilege('anon','public.save_staff_comp_off(uuid,uuid,date,uuid,uuid,uuid,text,integer,text)','EXECUTE') then
    raise exception 'Comp-off access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  other uuid := '00000000-0000-4000-8000-000000000004';
  z uuid := '00000000-0000-0000-0000-000000000000';
  day date := '2024-11-17';
  month date := '2024-11-01';
  batch uuid := gen_random_uuid();
  req uuid := gen_random_uuid();
  ver uuid;
  rev uuid;
  month_rev uuid;
  data jsonb;
  attendance jsonb := jsonb_build_object('employee_id',emp,'status','Present','clock_in','09:00','clock_out','18:00','remarks','');
  overtime jsonb := '{"start":"17:00","end":"18:00","reason":"Fixture overtime"}';
begin
  begin
    perform public.read_staff_comp_off(dev,day);
    raise exception 'Dev comp-off read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_comp_off(dev,emp,day,z,z,z,'grant',1,'Fixture');
    raise exception 'Dev comp-off write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_comp_off(hr,emp,day,z,z,z,'grant',1,'Fixture');
    raise exception 'Comp-off without attendance accepted';
  exception when sqlstate 'PA001' then null; end;

  perform public.save_staff_attendance(hr,day,z,batch,'workbook',
    jsonb_build_array(attendance,attendance || jsonb_build_object('employee_id',other)));
  ver := (public.read_staff_comp_off(hr,day)->>'day_revision')::uuid;
  begin
    perform public.save_staff_comp_off(hr,other,day,ver,z,z,'grant',1,'Fixture');
    raise exception 'Comp-off without an eligible off schedule accepted';
  exception when sqlstate 'PA001' then null; end;
  begin
    perform public.save_staff_comp_off(hr,emp,day,ver,gen_random_uuid(),z,'grant',1,'Fixture');
    raise exception 'Comp-off with stale schedule accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_comp_off(hr,emp,day,ver,z,z,'grant',3,'Fixture');
    raise exception 'Unsupported credit amount accepted';
  exception when invalid_parameter_value then null; end;
  month_rev := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  perform public.save_staff_comp_off(hr,emp,day,ver,z,z,'grant',1,'Fixture credit');
  data := public.read_staff_comp_off(hr,day);
  rev := (data->'people'->0->>'revision')::uuid;
  if data->'history'->0->>'off_source' is distinct from 'recurring'
    or data->'month_days'->0->>'half_units' is distinct from '1' then
    raise exception 'Comp-off amounts or off source incorrect';
  end if;
  begin
    perform public.close_staff_attendance_month(hr,month,month_rev,'Approved');
    raise exception 'Comp-off failed to invalidate stale closeout';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_comp_off(hr,emp,day,ver,z,z,'grant',2,'Fixture');
    raise exception 'Stale duplicate credit accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_overtime(hr,emp,day,ver,z,'save',overtime);
    raise exception 'Overtime accepted alongside comp-off';
  exception when sqlstate 'PA002' then null; end;
  begin
    perform public.save_staff_attendance(hr,day,ver,batch,'undo','[]');
    raise exception 'Undo invalidated comp-off';
  exception when sqlstate 'PA002' then null; end;

  perform public.save_staff_leave(hr,emp,'credit',jsonb_build_object('id',gen_random_uuid(),'code','CL','from',day,'days',1,'reason','Fixture credit'));
  perform public.save_staff_leave(hr,emp,'request',jsonb_build_object('id',req,'code','CL','from',day,'to',day,'reason','Fixture request'));
  begin
    perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Pending','status','Approved'));
    raise exception 'Approved leave overlapped comp-off';
  exception when sqlstate 'PA002' then null; end;
  perform public.save_staff_comp_off(hr,emp,day,ver,z,rev,'reverse',null,'Fixture reversal');
  data := public.read_staff_comp_off(hr,day);
  rev := (data->'people'->0->>'revision')::uuid;
  if data->'history'->0->>'reversal_reason' is distinct from 'Fixture reversal'
    or data->'month_days' is distinct from '[]'::jsonb then
    raise exception 'Reversal history or totals incorrect';
  end if;
  perform public.save_staff_overtime(hr,emp,day,ver,z,'save',overtime);
  begin
    perform public.save_staff_comp_off(hr,emp,day,ver,z,rev,'grant',2,'Fixture');
    raise exception 'Comp-off accepted alongside overtime';
  exception when sqlstate 'PA001' then null; end;
  perform public.save_staff_overtime(hr,emp,day,ver,(public.read_staff_overtime(hr,day)->'people'->0->>'revision')::uuid,'remove','{}');
  perform public.save_staff_comp_off(hr,emp,day,ver,z,rev,'grant',2,'Fixture replacement');
  data := public.read_staff_comp_off(hr,day);
  rev := (data->'people'->0->>'revision')::uuid;
  if jsonb_array_length(data->'history')<>2 or data->'month_days'->0->>'half_units' is distinct from '2' then
    raise exception 'Replacement must preserve reversal history and count only once';
  end if;
  month_rev := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  perform public.close_staff_attendance_month(hr,month,month_rev,'Approved');
  begin
    perform public.save_staff_comp_off(hr,emp,day,ver,z,rev,'reverse',null,'Fixture');
    raise exception 'Approved period credit was reversed';
  exception when sqlstate 'P6001' then null; end;
  month_rev := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  perform public.close_staff_attendance_month(hr,month,month_rev,'Locked');
  if public.read_staff_comp_off(hr,day)->>'month_status' is distinct from 'Locked' then
    raise exception 'Comp-off register failed to reflect month lock';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where module='comp-off')<>3 or
    exists (select 1 from public.logs where module='comp-off' and (message<>event_code or details is not null)) then
    raise exception 'Unexpected comp-off audit contents or count';
  end if;
  if (select count(*) from public.staff_comp_off where reversed_at is null)<>1 then
    raise exception 'Unexpected active credits';
  end if;
end $$;
rollback;
