begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003');
insert into public.app_users(id,full_name,role,is_active) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr',true),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev',true),
  ('00000000-0000-4000-8000-000000000003','Fixture Disabled','hr',false);
insert into public.employees(id,employee_code,full_name,status,date_of_joining) values
  ('00000000-0000-4000-8000-000000000004','LV01','Fixture Active','Active','2030-01-01'),
  ('00000000-0000-4000-8000-000000000005','LV02','Fixture Former','Left','2030-01-01'),
  ('00000000-0000-4000-8000-000000000006','LV03','Fixture Legacy','Active','2030-01-01');
insert into public.leave_types(code,name) values ('ZTEST','Legacy Fixture');
insert into public.leave_balances(employee_id,leave_type_id,year,opening)
select '00000000-0000-4000-8000-000000000006',id,2030,5 from public.leave_types where code='ZTEST';

do $$ begin
  if exists (select 1 from pg_class where oid in ('public.staff_leave_credits'::regclass,
      'public.staff_leave_requests'::regclass,'public.staff_leave_decisions'::regclass) and not relrowsecurity)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) as roles(r)
      cross join unnest(array['staff_leave_credits','staff_leave_requests','staff_leave_decisions']) as tables(t)
      where has_table_privilege(r,'public.' || t,'SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.read_staff_leave(uuid,uuid,integer)','execute')
    or has_function_privilege('anon','public.save_staff_leave(uuid,uuid,text,jsonb)','execute') then
    raise exception 'Leave access is not server-only';
  end if;
end $$;

set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  disabled_hr uuid := '00000000-0000-4000-8000-000000000003';
  emp uuid := '00000000-0000-4000-8000-000000000004';
  former uuid := '00000000-0000-4000-8000-000000000005';
  legacy uuid := '00000000-0000-4000-8000-000000000006';
  credit jsonb := '{"id":"00000000-0000-4000-8000-000000000007","code":"CL","from":"2030-06-02","days":2,"reason":"Private fixture credit"}';
  early jsonb := '{"id":"00000000-0000-4000-8000-000000000008","code":"CL","from":"2030-06-01","to":"2030-06-01","reason":"Private fixture request"}';
  late jsonb := '{"id":"00000000-0000-4000-8000-000000000009","code":"CL","from":"2030-06-03","to":"2030-06-04","reason":"Private fixture request"}';
  early_approve jsonb := jsonb_build_object('id',early->>'id','expected','Pending','status','Approved');
  late_approve jsonb := jsonb_build_object('id',late->>'id','expected','Pending','status','Approved');
  state jsonb;
begin
  begin
    perform public.read_staff_leave(dev,emp,2030);
    raise exception 'Dev read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_leave(disabled_hr,emp,'credit',credit);
    raise exception 'Disabled HR write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_staff_leave(hr,former,'request',early);
    raise exception 'Former employee request accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_leave(hr,emp,'request',early || '{"to":"2031-01-01"}'::jsonb);
    raise exception 'Cross-year request accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_leave(hr,legacy,'credit',credit);
    raise exception 'Legacy year write accepted';
  exception when sqlstate 'P4003' then null; end;
  if (public.read_staff_leave(hr,legacy,2030)->>'legacy')::boolean is distinct from true then
    raise exception 'Legacy flag missing';
  end if;
  begin
    perform public.save_staff_leave(hr,emp,'credit',credit || '{"days":1.25}'::jsonb);
    raise exception 'Invalid credit fraction accepted';
  exception when invalid_parameter_value then null; end;
  perform public.save_staff_leave(hr,emp,'credit',credit);
  perform public.save_staff_leave(hr,emp,'credit',credit);
  perform public.save_staff_leave(hr,emp,'request',early);
  perform public.save_staff_leave(hr,emp,'request',late);
  perform public.save_staff_leave(hr,emp,'request',late);
  begin
    perform public.save_staff_leave(hr,emp,'request',late || '{"code":"SL","id":"00000000-0000-4000-8000-000000000010"}');
    raise exception 'Overlapping different leave type accepted';
  exception when sqlstate 'P4001' then null; end;
  begin
    perform public.save_staff_leave(hr,emp,'decision',early_approve);
    raise exception 'Future credits used for earlier leave';
  exception when sqlstate 'P4002' then null; end;
  perform public.save_staff_leave(hr,emp,'decision',late_approve);
  perform public.save_staff_leave(hr,emp,'decision',late_approve);
  begin
    perform public.save_staff_leave(hr,emp,'decision',late_approve || '{"status":"Rejected"}');
    raise exception 'Stale decision accepted';
  exception when serialization_failure then null; end;
  state := public.read_staff_leave(hr,emp,2030);
  if jsonb_array_length(state->'credits') <> 1 or jsonb_array_length(state->'requests') <> 2
    or state->'requests'->0->>'status' <> 'Approved'
    or state->'requests'->1->>'status' <> 'Pending'
    or jsonb_array_length(state->'requests'->0->'decisions') <> 1 then
    raise exception 'Incorrect pending, approved or idempotency state: %',state;
  end if;
  perform public.save_staff_leave(hr,emp,'decision',late_approve || '{"expected":"Approved","status":"Cancelled"}');
  perform public.save_staff_leave(hr,emp,'request',late || '{"id":"00000000-0000-4000-8000-000000000010"}');
  perform public.save_staff_leave(hr,emp,'decision',late_approve || '{"id":"00000000-0000-4000-8000-000000000010"}');
  if jsonb_array_length(public.read_staff_leave(hr,emp,2031)->'requests') <> 0 then
    raise exception 'Requests escaped the selected year';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where module='leave') <> 7 or
    exists (select 1 from public.logs where module='leave' and
      (message<>event_code or details is not null or user_id is null)) then
    raise exception 'Unexpected leave audit contents or event count';
  end if;
end $$;
rollback;
