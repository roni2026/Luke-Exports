-- Run on an isolated Supabase staging project as a database administrator.
-- Reads catalog metadata only. Does not query employee or auth-user rows.
begin transaction read only;

select
  to_regclass('public.app_users') as role_table,
  to_regclass('public.employees') as employee_table,
  to_regclass('storage.objects') as storage_objects,
  to_regclass('supabase_migrations.schema_migrations') as migration_history;

select n.nspname as schema_name, c.relname as relation_name,
       c.relkind as relation_kind, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced, c.reloptions
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by 1, 2;

select table_schema, table_name, column_name, udt_schema, udt_name, is_nullable
from information_schema.columns
where table_schema in ('public', 'storage')
order by table_schema, table_name, ordinal_position;

select n.nspname as schema_name, c.relname as relation_name,
       con.conname as constraint_name, con.contype as constraint_type,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
order by 1, 2, 3;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by 1, 2, 3;

-- Effective privileges include grants inherited through other roles and PUBLIC.
select n.nspname as schema_name, c.relname as relation_name,
       r.role_name, p.privilege,
       has_table_privilege(r.role_name, c.oid, p.privilege) as table_access,
       case when p.privilege in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
            then has_any_column_privilege(r.role_name, c.oid, p.privilege)
       end as any_column_access
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join (values ('anon'), ('authenticated')) r(role_name)
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                   ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by 1, 2, 3, 4;

-- Inventory callable routines without printing their bodies.
select n.nspname as schema_name, p.proname as routine_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'storage')
order by 1, 2, 3;

rollback;
