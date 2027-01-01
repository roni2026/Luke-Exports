# Phase 1 — verify access before changing policies

Vite still runs the fictional-data preview. Next.js now requires an active
Supabase membership and separates the HR workspace from the Dev log view.
The protected HR screens still use fictional, in-memory data; this checkpoint
does not connect employee, import, leave, or attendance records to Supabase.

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

The original attachment was used privately to build
[`20261231000100_phase_1_access.sql`](../migrations/20261231000100_phase_1_access.sql).
Do not rerun `schema.sql` on an existing database or use this inventory as a
migration. Check staging for differences from the original schema or any
additional exposed views, functions, and bucket rules. Then review and apply
only the new migration to an isolated staging copy with the baseline installed.
The transaction intentionally fails if required baseline tables are missing or
more than one active Dev already exists. Do not change existing accounts just
to force the migration through without reviewing why.

This migration closes direct browser access to the listed business tables and
the three employee-file buckets until audited data flows are implemented. It
does not remove employee records or files. Dev can read only the fields needed
for approved new diagnostic events; historical free-form messages are not
exposed. The service role can append logs but cannot change or delete them via
the application database role. Keep that key private: it remains privileged
elsewhere in Supabase.

## Start Next.js against staging

1. In Supabase Auth, disable public sign-up and anonymous sign-ins. Create a
   confirmed fictional HR account and a confirmed fictional Dev account. As the
   owner, add their UUIDs to `public.app_users` with `role` set to `hr` or `dev`
   and `is_active` true. Create a separate Auth account without an `app_users`
   row to test denial.
2. On a trusted machine, set the three Supabase variables from `.env.example`
   in `.env.local`. Don't use real employee data or post secrets in chat.
3. Run `pnpm install --frozen-lockfile`, `pnpm build:next`, then `pnpm start`.
   Open the Next.js URL; `pnpm dev` is the separate Vite preview. The Next.js
   session uses an HTTP-only cookie with a maximum duration of 15 minutes and
   does not silently refresh. HR inactivity and staff sign-out clear the app
   session. Supabase access tokens already issued can remain valid until their
   Auth expiry; disabling `app_users.is_active` blocks the app and RLS
   immediately on the next request.
4. Use **HR workspace** and **Developer console** on the sign-in form with their
   matching accounts. Try the wrong role, wrong password, and unlisted account.
   Refresh the Dev console to see persisted login, denial, view and logout
   events. Check that no passwords, tokens, email addresses, or employee fields
   appear in log output. After Dev signs in, disable that staging membership,
   refresh, and confirm that the Dev console no longer loads.
5. For a disposable Postgres check with Docker,
   run `sh tests/verify-phase-1.sh /path/to/original-schema.sql` from the repo
   root. The script loads the original only into a temporary container with no
   external network. It tests SQL grants and RLS, not hosted Supabase Auth.

## Staging acceptance checks (pending)

Use a signed-out client and separate fictional HR, Dev, and unlisted identities.
Enroll HR and Dev through an owner-controlled `app_users` change; never grant
access based on user-editable Auth metadata. Test with the public client key and
the appropriate identity's session, not the service-role key or SQL Editor as
owner, which can bypass RLS. Use disposable test records for write checks.

| Identity | Expected result |
| --- | --- |
| Signed out / unlisted | No access to employee records, exports, private files, role administration, or logs. |
| HR | Can open the protected fictional workspace. No direct business data access yet; no role changes, Dev logs, or employee hard deletes. |
| Dev | Can read approved diagnostics only; cannot read or change employee, import, leave, or attendance data, export employee records, or download private files. |
| HR and Dev | Cannot update or delete audit entries. Removing an app role denies privileged access even with a still-valid Auth session. |

Verify those expectations against direct Supabase requests and, once available,
against the app endpoints. An empty response can be an RLS denial; verify a
denied write leaves the disposable fixture unchanged using a separate authorized
session. For Storage, check both object access and bucket visibility. Repeat the
app checks while signed out and after role removal. Neither the offline tests
nor the inventory verifies these outcomes.
