# Phase 1 — verify access before changing policies

The Vite and Next.js builds mount the same offline preview. The HR/Dev selector
does not sign in to Supabase, and the Make edge function only exposes a health
route. Passing the app builds or switching preview roles does not verify access.

## Get the staging baseline

1. Confirm the Supabase project is an isolated staging project containing only
   fictional records. Do not connect a production employee database to Make.
2. Save `phase-1-inventory.sql` to an approved workstation and run it against
   staging, for example `psql -X -v ON_ERROR_STOP=1 "$STAGING_DATABASE_URL" -f
   supabase/review/phase-1-inventory.sql`. Keep the connection string local. Run
   the file this way to capture every result set. It runs in a read-only
   transaction and does not read employee or Auth user rows.
3. Provide a reviewed schema-only baseline or sanitized inventory results, the
   latest applied migration version if one exists, and the public/private flag
   for each app bucket. Include the definitions of app policy helper functions
   and views after removing secrets and identifying literals. Do not provide
   employee rows, object names, account UUIDs, credentials, or data dumps. If
   staging has no app tables, provide the original schema as a reference.

The repository does not contain that baseline. Do not rerun `schema.sql` on an
existing database. Do not treat this inventory as a migration or apply it through
`supabase db push`. After reviewing the baseline, put schema and policy changes
in a new versioned migration and test it on staging before considering live use.

## Staging acceptance checks (pending)

Use a signed-out client and separate fictional HR, Dev, and unlisted identities.
Enroll HR and Dev through an owner-controlled `app_users` change; never grant
access based on user-editable Auth metadata. Test with the public client key and
the appropriate identity's session, not the service-role key or SQL Editor as
owner, which can bypass RLS. Use disposable test records for write checks.

| Identity | Expected result |
| --- | --- |
| Signed out / unlisted | No access to employee records, exports, private files, role administration, or logs. |
| HR | Can perform authorized employee, import, leave, and attendance tasks once those are backed by the server. Cannot change roles, read Dev logs, or hard-delete employees. |
| Dev | Can read approved diagnostics only; cannot read or change employee, import, leave, or attendance data, export employee records, or download private files. |
| HR and Dev | Cannot update or delete audit entries. Removing an app role denies privileged access even with a still-valid Auth session. |

Verify those expectations against direct Supabase requests and, once available,
against the app endpoints. An empty response can be an RLS denial; verify a
denied write leaves the disposable fixture unchanged using a separate authorized
session. For Storage, check both object access and bucket visibility. Repeat the
app checks while signed out and after role removal. Neither the offline tests
nor the inventory verifies these outcomes.
