-- Disposable fixture assertions, not a migration.
begin;
insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000000004');
insert into public.app_users(id, full_name, role) values
  ('00000000-0000-4000-8000-000000000001', 'Fixture HR', 'hr'),
  ('00000000-0000-4000-8000-000000000002', 'Fixture Dev', 'dev');
insert into public.employees(full_name) values ('Fixture Employee');
insert into public.logs(type, message) values ('activity', 'Legacy diagnostic');
insert into storage.objects(bucket_id) values ('photos');
create policy fixture_other_storage on storage.objects for all to authenticated
  using (true) with check (true);

do $$ begin
  if exists (select 1 from storage.buckets where id in ('photos','documents','attendance') and public) then
    raise exception 'Employee buckets must remain private';
  end if;
  begin
    insert into public.app_users(id, full_name, role)
      values ('00000000-0000-4000-8000-000000000004', 'Other Dev', 'dev');
    raise exception 'Second active Dev unexpectedly accepted';
  exception when unique_violation then null;
  end;
end $$;

set local role service_role;
insert into public.logs(type, message, event_code) values ('activity', 'login_hr', 'login_hr');
do $$ begin
  if has_table_privilege(current_user, 'public.logs', 'UPDATE,DELETE,TRUNCATE') then
    raise exception 'Writer must not rewrite logs';
  end if;
end $$;
reset role;

set local role anon;
do $$ begin
  if has_any_column_privilege(current_user, 'public.app_users', 'SELECT')
     or has_any_column_privilege(current_user, 'public.employees', 'SELECT')
     or has_any_column_privilege(current_user, 'public.logs', 'SELECT') then
    raise exception 'Anonymous access was granted';
  end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$ begin
  if not public.is_hr() or public.is_dev()
     or (select count(id) from public.app_users where role = 'hr') <> 1 then
    raise exception 'HR cannot resolve own active membership';
  end if;
  if exists (select id from public.logs) or exists (select id from storage.objects)
     or has_any_column_privilege(current_user, 'public.app_users', 'INSERT,UPDATE')
     or has_table_privilege(current_user, 'public.employees', 'DELETE')
     or has_any_column_privilege(current_user, 'public.employees', 'SELECT,INSERT,UPDATE') then
    raise exception 'HR has unintended direct data access';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$ begin
  if not public.is_dev() or public.is_hr()
     or (select count(id) from public.app_users) <> 1
     or (select count(id) from public.logs where event_code = 'login_hr') <> 1
     or (select count(id) from public.logs) <> 1 then
    raise exception 'Dev membership or sanitized diagnostic read is wrong';
  end if;
  if exists (select id from storage.objects)
     or has_any_column_privilege(current_user, 'public.employees', 'SELECT')
     or has_column_privilege(current_user, 'public.logs', 'message', 'SELECT')
     or has_column_privilege(current_user, 'public.logs', 'details', 'SELECT')
     or has_table_privilege(current_user, 'public.logs', 'DELETE,TRUNCATE')
     or has_any_column_privilege(current_user, 'public.logs', 'INSERT,UPDATE') then
    raise exception 'Dev has unintended access';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
do $$ begin
  if public.is_hr() or public.is_dev() or exists (select id from public.logs)
     or exists (select id from public.app_users) then
    raise exception 'Unlisted user has access';
  end if;
end $$;
reset role;

update public.app_users set is_active = false where role = 'dev';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$ begin
  if public.is_dev() or exists (select id from public.logs) or exists (select id from public.app_users) then
    raise exception 'Inactive Dev still has access';
  end if;
end $$;
rollback;
