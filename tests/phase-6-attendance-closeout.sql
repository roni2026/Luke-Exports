begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000003','M01','Fixture A','Active','2020-01-01'),
  ('00000000-0000-4000-8000-000000000004','M02','Fixture B','Active','2020-01-01');
insert into public.payroll_runs(month,status) values ('2024-12-01','Approved');
do $$ begin
  if not (select relrowsecurity from pg_class where oid='public.staff_attendance_months'::regclass)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) as roles(r)
      where has_table_privilege(r,'public.staff_attendance_months','SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.close_staff_attendance_month(uuid,date,uuid,text)','execute')
    or has_function_privilege('anon','public.read_staff_attendance_month(uuid,date)','execute')
    or has_function_privilege('service_role','public.bump_staff_attendance_month(date)','execute') then
    raise exception 'Closeout access is not server-only';
  end if;
end $$;

set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  other uuid := '00000000-0000-4000-8000-000000000004';
  original uuid := '00000000-0000-4000-8000-000000000005';
  followup uuid := '00000000-0000-4000-8000-000000000006';
  req uuid := '00000000-0000-4000-8000-000000000007';
  spanning uuid := '00000000-0000-4000-8000-000000000008';
  month date := '2024-11-01';
  day date := '2024-11-28';
  empty_version uuid := '00000000-0000-0000-0000-000000000000';
  day_version uuid;
  version_before_leave uuid;
  row_a jsonb := jsonb_build_object('employee_id',emp,'status','Present','clock_in','','clock_out','','remarks','Private fixture');
  row_b jsonb := jsonb_build_object('employee_id',other,'status','Half day','clock_in','','clock_out','','remarks','');
  report jsonb;
begin
  begin
    perform public.read_staff_attendance_month(dev,month);
    raise exception 'Dev read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.close_staff_attendance_month(dev,month,empty_version,'Approved');
    raise exception 'Dev closeout accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.close_staff_attendance_month(hr,'2024-09-01',empty_version,'Approved');
    raise exception 'Empty month approved';
  exception when sqlstate 'P6003' then null; end;
  begin
    perform public.close_staff_attendance_month(hr,'2024-12-01',empty_version,'Approved');
    raise exception 'Legacy month approved';
  exception when sqlstate 'P6002' then null; end;
  begin
    perform public.close_staff_attendance_month(hr,date_trunc('month',now() at time zone 'Asia/Kolkata')::date,empty_version,'Approved');
    raise exception 'Current month approved';
  exception when invalid_parameter_value then null; end;

  perform public.save_staff_attendance(hr,day,empty_version,original,'workbook',jsonb_build_array(row_a,row_b));
  day_version := (public.read_staff_attendance(hr,day)->>'revision')::uuid;
  version_before_leave := (public.read_staff_attendance_month(hr,month)->>'revision')::uuid;
  begin
    perform public.close_staff_attendance_month(hr,month,version_before_leave,'Locked');
    raise exception 'Open month locked directly';
  exception when invalid_parameter_value then null; end;
  perform public.save_staff_leave(hr,emp,'credit',jsonb_build_object(
    'id',gen_random_uuid(),'code','CL','from',day,'days',1,'reason','Fixture credit'));
  perform public.save_staff_leave(hr,emp,'request',jsonb_build_object(
    'id',req,'code','CL','from',day,'to',day,'reason','Fixture request'));
  perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Pending','status','Approved'));
  begin
    perform public.close_staff_attendance_month(hr,month,version_before_leave,'Approved');
    raise exception 'Stale review approved';
  exception when serialization_failure then null; end;
  report := public.read_staff_attendance_month(hr,month);
  if report->>'can_approve' is distinct from 'true' or report->'rows'->0->>'leave_days' is distinct from '1'
    or report->'rows'->0->>'present' is distinct from '0' or report->'rows'->1->>'half_days' is distinct from '1'
    or report->'rows'->0 ? 'remarks' then
    raise exception 'Monthly totals or output projection incorrect';
  end if;
  report := public.close_staff_attendance_month(hr,month,(report->>'revision')::uuid,'Approved');
  if report->>'status' is distinct from 'Approved' or report->>'approved_at' is null
    or public.read_staff_attendance_month_status(hr,month) is distinct from 'Approved' then
    raise exception 'Approval status did not persist';
  end if;
  begin
    perform public.save_staff_attendance(hr,day,day_version,followup,'manual',jsonb_build_array(row_b || '{"status":"Absent"}'));
    raise exception 'Approved attendance edited';
  exception when sqlstate 'P6001' then null; end;
  begin
    perform public.save_staff_attendance(hr,day,day_version,original,'undo','[]');
    raise exception 'Approved attendance undone';
  exception when sqlstate 'P6001' then null; end;
  begin
    perform public.save_staff_leave(hr,emp,'decision',jsonb_build_object('id',req,'expected','Approved','status','Cancelled'));
    raise exception 'Approved leave cancelled for a closed month';
  exception when sqlstate 'P6001' then null; end;
  perform public.save_staff_leave(hr,other,'credit',jsonb_build_object(
    'id',gen_random_uuid(),'code','CL','from','2024-10-01','days',2,'reason','Fixture credit'));
  perform public.save_staff_leave(hr,other,'request',jsonb_build_object(
    'id',spanning,'code','CL','from','2024-10-31','to','2024-11-01','reason','Fixture request'));
  begin
    perform public.save_staff_leave(hr,other,'decision',jsonb_build_object('id',spanning,'expected','Pending','status','Approved'));
    raise exception 'Spanning leave approved despite closed month';
  exception when sqlstate 'P6001' then null; end;
  if public.read_staff_attendance_month(hr,'2024-10-01')->>'revision' is distinct from empty_version::text
    or public.read_staff_leave(hr,other,2024)->'requests'->0->>'status' is distinct from 'Pending'
    or public.read_staff_leave(hr,emp,2024)->'requests'->0->>'status' is distinct from 'Approved'
    or public.read_staff_attendance(hr,day)->'people'->1->'entry' is distinct from row_b then
    raise exception 'Failed operations changed records';
  end if;
  report := public.close_staff_attendance_month(hr,month,(report->>'revision')::uuid,'Locked');
  if report->>'status' is distinct from 'Locked' or report->>'locked_at' is null then
    raise exception 'Lock status did not persist';
  end if;
end $$;
reset role;
update public.employees set full_name='Changed name' where employee_code='M01';
set local role service_role;
do $$ begin
  if public.read_staff_attendance_month('00000000-0000-4000-8000-000000000001','2024-11-01')
    ->'rows'->0->>'name' is distinct from 'Fixture A' then raise exception 'Frozen report changed after roster edit'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where event_code in ('attendance_month_approved','attendance_month_locked'))<>2
    or exists (select 1 from public.logs where module='attendance' and (message<>event_code or details is not null)) then
    raise exception 'Unexpected closeout audit contents';
  end if;
end $$;
rollback;
