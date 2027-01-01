begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','R01','Fixture A','Active','2020-01-01');
insert into public.staff_attendance_days(work_date) values ('2024-12-25'),('2024-12-26'),('2025-01-10');
insert into public.staff_comp_off(work_date,employee_id,half_units,off_source,reason,granted_by)
  select d, '00000000-0000-4000-8000-000000000003', units, 'override', 'Fixture credit','00000000-0000-4000-8000-000000000001'
  from (values ('2024-12-25'::date,1),('2024-12-26'::date,1),('2025-01-10'::date,2)) f(d,units);
do $$ begin
  if not (select relrowsecurity from pg_class where oid='public.staff_comp_off_allocations'::regclass)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) r
      where has_table_privilege(r,'public.staff_comp_off_allocations','SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.save_staff_leave(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('service_role','public.save_staff_leave_phase4(uuid,uuid,text,jsonb)','EXECUTE') then
    raise exception 'Allocation access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  z uuid := '00000000-0000-0000-0000-000000000000';
  first_id uuid := gen_random_uuid();
  half_id uuid := gen_random_uuid();
  full_id uuid := gen_random_uuid();
  clash_id uuid := gen_random_uuid();
  competing_id uuid := gen_random_uuid();
  rev uuid;
  info jsonb;
  approve jsonb := '{"expected":"Pending","status":"Approved"}';
  cancel jsonb := '{"expected":"Approved","status":"Cancelled"}';
  request jsonb := '{"code":"CO","reason":"Fixture request"}';
begin
  begin
    perform public.save_staff_leave(dev,emp,'request',request || jsonb_build_object('id',first_id,'from','2025-01-02','to','2025-01-02'));
    raise exception 'Dev request accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_leave(hr,emp,'credit',request || jsonb_build_object('id',first_id,'from','2025-01-02','days',1));
    raise exception 'Manual CO leave credit accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',first_id,'from','2025-01-02','to','2025-01-03'));
    raise exception 'Multi-day CO request accepted';
  exception when sqlstate 'PB001' then null; end;
  perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',first_id,'from','2024-12-26','to','2024-12-26'));
  begin
    perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',first_id));
    raise exception 'Later or same-day credit funded an earlier request';
  exception when sqlstate 'P4002' then null; end;

  perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',half_id,'from','2025-01-02','to','2025-01-02'));
  if public.read_staff_leave(hr,emp,2025)->'comp_off'->>'booked_half_units' is distinct from '0' then
    raise exception 'Pending request reserved credits';
  end if;
  perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',half_id));
  perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',half_id));
  if public.read_staff_leave(hr,emp,2025)->'comp_off'->>'booked_half_units' is distinct from '2'
    or public.read_staff_attendance(hr,'2025-01-02')->'people'->0->>'leave' is distinct from 'CO' then
    raise exception 'Approved CO missing from balance or attendance';
  end if;
  select public.read_staff_comp_off(hr,'2024-12-25') into info;
  -- The earned dates are fixture credits without seeded punches; the register
  -- still shows their history and the RPC enforces allocation on reversal.
  begin
    perform public.save_staff_comp_off(hr,emp,'2024-12-25',(info->>'day_revision')::uuid,z,
      (info->'history'->0->>'id')::uuid,'reverse',null,'Fixture reversal');
    raise exception 'A booked credit was reversed';
  exception when sqlstate 'PB002' then null; end;
  perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',competing_id,'from','2025-01-03','to','2025-01-03'));
  begin
    perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',competing_id));
    raise exception 'Comp-off double-spend accepted';
  exception when sqlstate 'P4002' then null; end;

  perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',full_id,'from','2025-01-11','to','2025-01-11'));
  perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',full_id));
  if public.read_staff_leave(hr,emp,2025)->'comp_off'->>'booked_half_units' is distinct from '4' then
    raise exception 'Full credit was not booked';
  end if;
  perform public.save_staff_leave(hr,emp,'decision',cancel || jsonb_build_object('id',full_id));
  if public.read_staff_leave(hr,emp,2025)->'comp_off'->>'booked_half_units' is distinct from '2' then
    raise exception 'Cancellation did not restore the full credit';
  end if;
  perform public.save_staff_attendance(hr,'2025-01-12',z,gen_random_uuid(),'manual',jsonb_build_array(
    jsonb_build_object('employee_id',emp,'status','Present','clock_in','09:00','clock_out','18:00','remarks','')));
  perform public.save_staff_leave(hr,emp,'request',request || jsonb_build_object('id',clash_id,'from','2025-01-12','to','2025-01-12'));
  begin
    perform public.save_staff_leave(hr,emp,'decision',approve || jsonb_build_object('id',clash_id));
    raise exception 'Saved worked attendance overwritten';
  exception when sqlstate 'PB003' then null; end;
  if public.read_staff_leave(hr,emp,2025)->'comp_off'->>'booked_half_units' is distinct from '2' then
    raise exception 'Failed approval changed allocations';
  end if;
  rev := (public.read_staff_attendance_month(hr,'2025-01-01')->>'revision')::uuid;
  perform public.close_staff_attendance_month(hr,'2025-01-01',rev,'Approved');
  begin
    perform public.save_staff_leave(hr,emp,'decision',cancel || jsonb_build_object('id',half_id));
    raise exception 'Closed attendance allowed cancellation';
  exception when sqlstate 'P6001' then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.staff_comp_off_allocations)<>3
    or exists (select 1 from public.logs where module='leave' and (message<>event_code or details is not null)) then
    raise exception 'Unexpected allocations or sensitive log contents';
  end if;
end $$;
rollback;
