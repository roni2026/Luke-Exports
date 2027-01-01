begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name,status,date_of_joining,date_of_leaving) values
  ('00000000-0000-4000-8000-000000000003','S01','Fixture Active','Active','2020-01-01',null),
  ('00000000-0000-4000-8000-000000000004','S02','Fixture Former','Left','2020-01-01','2022-01-01'),
  ('00000000-0000-4000-8000-000000000005','S03','Fixture Future','Active',(now() at time zone 'Asia/Kolkata')::date+10,null);
insert into public.shift_assignments(employee_id,work_date,is_weekly_off)
  values ('00000000-0000-4000-8000-000000000003',(now() at time zone 'Asia/Kolkata')::date+30,true);
do $$ begin
  if exists (select 1 from pg_class where oid in ('public.staff_shift_templates'::regclass,
    'public.staff_shift_recurring'::regclass,'public.staff_shift_overrides'::regclass,
    'public.staff_schedule_revisions'::regclass) and not relrowsecurity)
    or exists (select 1 from unnest(array['anon','authenticated','service_role']) r
      cross join unnest(array['staff_shift_templates','staff_shift_recurring','staff_shift_overrides','staff_schedule_revisions']) t
      where has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE'))
    or has_function_privilege('authenticated','public.read_staff_schedule(uuid,uuid,date)','EXECUTE')
    or has_function_privilege('anon','public.save_staff_schedule(uuid,uuid,date,uuid,text,uuid)','EXECUTE')
    or has_function_privilege('service_role','public.staff_schedule_for_day(uuid,date)','EXECUTE') then
    raise exception 'Scheduling access is not server-only';
  end if;
end $$;
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  former uuid := '00000000-0000-4000-8000-000000000004';
  future uuid := '00000000-0000-4000-8000-000000000005';
  zero uuid := '00000000-0000-0000-0000-000000000000';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  sunday date := today+7-extract(dow from today)::integer;
  day_shift uuid;
  night_shift uuid;
  rev uuid;
  data jsonb;
begin
  begin
    perform public.read_staff_day_schedule(dev,today);
    raise exception 'Dev schedule read accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_staff_shift(dev,'Fixture invalid','09:00','17:00',array[0]);
    raise exception 'Dev schedule write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_staff_shift(hr,'Fixture duplicate offs','09:00','17:00',array[0,0]);
    raise exception 'Invalid weekly offs accepted';
  exception when invalid_parameter_value then null; end;
  perform public.create_staff_shift(hr,'Fixture Day','09:00','17:00',array[0]);
  perform public.create_staff_shift(hr,'Fixture Night','22:00','06:00','{}');
  begin
    perform public.create_staff_shift(hr,' fixture day ','08:00','18:00','{}');
    raise exception 'Duplicate shift name accepted';
  exception when unique_violation then null; end;
  data := public.read_staff_schedule(hr,emp,today);
  day_shift := (data->'templates'->0->>'id')::uuid;
  night_shift := (data->'templates'->1->>'id')::uuid;
  if data->'selection'->>'revision' is distinct from zero::text
    or data->'templates'->1->>'ends_at' is distinct from '06:00' then
    raise exception 'Initial schedule or overnight shift invalid';
  end if;
  begin
    perform public.save_staff_schedule(hr,emp,today-1,zero,'recurring',day_shift);
    raise exception 'Backdated schedule accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_schedule(hr,emp,today+367,zero,'recurring',day_shift);
    raise exception 'Too distant schedule accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_staff_schedule(hr,former,today,zero,'recurring',day_shift);
    raise exception 'Former employee scheduled';
  exception when sqlstate 'P8001' then null; end;
  begin
    perform public.save_staff_schedule(hr,future,today,zero,'override',night_shift);
    raise exception 'Pre-joining shift accepted';
  exception when sqlstate 'P8001' then null; end;
  perform public.save_staff_schedule(hr,emp,today,zero,'recurring',day_shift);
  data := public.read_staff_schedule(hr,emp,sunday)->'selection';
  rev := (data->>'revision')::uuid;
  if data->'effective'->>'source' is distinct from 'recurring' or data->'effective'->>'off' is distinct from 'true'
    or public.read_staff_day_schedule(hr,sunday+1)->emp::text->'shift'->>'name' is distinct from 'Fixture Day' then
    raise exception 'Recurring weekly off not resolved';
  end if;
  begin
    perform public.save_staff_schedule(hr,emp,sunday,zero,'override',night_shift);
    raise exception 'Stale schedule accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_staff_schedule(hr,emp,today+30,rev,'override',night_shift);
    raise exception 'Legacy schedule overridden';
  exception when sqlstate 'P8002' then null; end;
  if public.read_staff_day_schedule(hr,today+30)->emp::text->>'source' is distinct from 'legacy' then
    raise exception 'Legacy schedule flag missing';
  end if;
  perform public.save_staff_schedule(hr,emp,sunday,rev,'override',night_shift);
  data := public.read_staff_schedule(hr,emp,sunday)->'selection';
  rev := (data->>'revision')::uuid;
  if data->'effective'->>'source' is distinct from 'override' or data->'effective'->>'off' is distinct from 'false'
    or data->'effective'->'shift'->>'name' is distinct from 'Fixture Night'
    or public.read_staff_day_schedule(hr,sunday+1)->emp::text->>'source' is distinct from 'recurring' then
    raise exception 'One-day working override not applied or leaked to another date';
  end if;
  perform public.save_staff_schedule(hr,emp,sunday,rev,'clear_override',null);
  data := public.read_staff_schedule(hr,emp,sunday)->'selection';
  rev := (data->>'revision')::uuid;
  if data->'override' is distinct from 'null'::jsonb or data->'effective'->>'off' is distinct from 'true' then
    raise exception 'Removing override did not restore weekly off';
  end if;
  perform public.save_staff_schedule(hr,emp,sunday+1,rev,'override',null);
  data := public.read_staff_schedule(hr,emp,sunday+1)->'selection';
  rev := (data->>'revision')::uuid;
  if data->'effective'->>'off' is distinct from 'true' or data->'effective'->>'source' is distinct from 'override' then
    raise exception 'One-day off not resolved';
  end if;
  perform public.save_staff_schedule(hr,emp,sunday+2,rev,'recurring',null);
  data := public.read_staff_schedule(hr,emp,sunday+3)->'selection';
  if data->'effective' is distinct from 'null'::jsonb then raise exception 'Recurring schedule did not end'; end if;
  perform public.save_staff_schedule(hr,emp,sunday+2,(data->>'revision')::uuid,'clear_recurring',null);
  if public.read_staff_day_schedule(hr,sunday+3)->emp::text->'shift'->>'name' is distinct from 'Fixture Day' then
    raise exception 'Removing recurring change did not restore prior assignment';
  end if;
end $$;
reset role;
update public.employees set date_of_joining=(now() at time zone 'Asia/Kolkata')::date
  where employee_code='S01';
set local role service_role;
do $$ begin
  if public.read_staff_day_schedule('00000000-0000-4000-8000-000000000001',(now() at time zone 'Asia/Kolkata')::date)
    ? '00000000-0000-4000-8000-000000000003' then raise exception 'Prior employment shift carried forward'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.logs where module='schedule')<>8
    or exists (select 1 from public.logs where module='schedule' and (message<>event_code or details is not null))
    or exists (select 1 from public.staff_attendance_entries)
    or exists (select 1 from public.staff_leave_credits)
    or (select count(*) from public.shift_assignments)<>1 then
    raise exception 'Unexpected audit contents or side effects on attendance, leave, or legacy schedules';
  end if;
end $$;
rollback;
