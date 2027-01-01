-- Forward-only: expects the installed Employee Master baseline. Apply on staging first.
begin;

create or replace function public.is_hr()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (
  select 1 from public.app_users
  where id = (select auth.uid()) and role = 'hr' and is_active
) $$;

create or replace function public.is_dev()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (
  select 1 from public.app_users
  where id = (select auth.uid()) and role = 'dev' and is_active
) $$;

revoke all on function public.is_hr(), public.is_dev() from public, anon;
grant execute on function public.is_hr(), public.is_dev() to authenticated;

create unique index app_users_one_active_dev
  on public.app_users (role) where role = 'dev' and is_active;

-- Employee modules remain offline for this phase. Do not leave alternate
-- PostgREST access paths for unimplemented, unaudited business mutations.
-- Restrictive policies also prevent an existing permissive policy from
-- reopening these tables. Future migrations will open narrowly scoped paths.
do $$
declare
  t text;
  cols text;
begin
  foreach t in array array[
    'app_users','logs','dev_settings','employees','statutory_ids','bank_details',
    'pay_components','pay_grades','salary_structures','statutory_rates',
    'payroll_runs','payslips','payroll_adjustments','loans','payments',
    'leave_types','leave_balances','leave_records','shifts','shift_assignments',
    'attendance_uploads','attendance','holidays','employee_documents',
    'employee_history','checklists','events','company_posts','performance_reviews',
    'trainings','tickets','assets','positions','applicants','transport_schedules',
    'quick_links','design_templates','email_settings','email_log','company_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols
    from pg_attribute
    where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped;
    execute format('revoke all (%s) on table public.%I from public, anon, authenticated', cols, t);
    if t not in ('app_users', 'logs') then
      execute format('drop policy if exists hr_all on public.%I', t);
      execute format(
        'create policy phase_1_no_direct_access on public.%I as restrictive for all to anon, authenticated using (false) with check (false)', t
      );
    end if;
  end loop;
end $$;

revoke all on sequence public.employee_code_seq from public, anon, authenticated;
drop policy if exists dev_all on public.dev_settings;

drop policy if exists read_self on public.app_users;
create policy read_self on public.app_users for select to authenticated
  using (id = (select auth.uid()) and is_active);
create policy phase_1_self_only on public.app_users as restrictive for all to anon, authenticated
  using (id = (select auth.uid()) and is_active) with check (false);
grant select (id, role, is_active) on public.app_users to authenticated;

-- Keep existing rows intact, but expose only safe, enumerated Phase 1 events.
alter table public.logs add column event_code text check (event_code in (
  'login_hr', 'login_dev', 'login_denied', 'logout_hr', 'logout_dev',
  'workspace_view', 'console_view', 'console_read_failed', 'session_check_failed'
));
drop policy if exists dev_read on public.logs;
create policy dev_read on public.logs for select to authenticated
  using ((select public.is_dev()) and event_code is not null);
create policy phase_1_dev_events_only on public.logs as restrictive for all to anon, authenticated
  using ((select public.is_dev()) and event_code is not null) with check (false);
grant select (id, at, type, level, event_code, request_id) on public.logs to authenticated;

revoke all on table public.logs from service_role;
revoke all on sequence public.logs_id_seq from public, anon, authenticated, service_role;
grant insert (type, level, user_id, request_id, module, message, event_code)
  on public.logs to service_role;
grant usage on sequence public.logs_id_seq to service_role;

-- Close direct object access until audited backend file flows are built.
update storage.buckets set public = false where id in ('photos', 'documents', 'attendance');
drop policy if exists hr_files on storage.objects;
create policy phase_1_private_employee_files on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id not in ('photos','documents','attendance'))
  with check (bucket_id not in ('photos','documents','attendance'));

commit;
