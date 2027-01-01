# Luke Exports — deploy to Supabase and Render

Deploy **to isolated staging first**, with fictional employee records and files. Use one Render Node web service for Next.js and one Supabase project for Postgres, Auth and private Storage. The Make/Vite preview is offline; never enter real credentials or employee information there.

## 1. Prepare Supabase

1. Create or identify a dedicated staging project. Keep the original schema, project credentials, and backups private. In SQL Editor, verify the project and run `select to_regclass('public.app_users'), to_regclass('public.employees');`.
2. **New, empty project only:** review and run the original, private `schema.sql` once. It is not in Git. It sets up the baseline tables and Storage buckets. **Existing app project:** never rerun `schema.sql`. Identify the last applied migration from your deployment records and compare the schema with the [read-only inventory](supabase/review/phase-1-inventory.sql). If the migration state is uncertain or inconsistent, stop and reconcile it before applying anything.
3. Review and apply only unapplied files from [`supabase/migrations/`](supabase/migrations/), in filename order, from `20261231000100_phase_1_access.sql` through `20261231001300_phase_11_comp_off_redemption.sql`. If Phase 10 is already installed, for example, apply only the Phase 11 file. Use your existing migration workflow: if using SQL Editor, record each successful filename; don't mix manual execution with an unreconciled CLI migration history. Stop at the first error. Render does not run these migrations. This branding and login update adds no migration.
4. Confirm `photos`, `documents` and `attendance` are private in **Storage → Buckets**. Do not enable public file URLs.

## 2. Provision the two staff accounts

1. In **Authentication → Sign In / Providers**, enable email/password. Disable public sign-ups, anonymous sign-ins and unused providers.
2. In **Authentication → Users**, create and confirm `hr@lukeexports.com` and `dev@lukeexports.com`. Set strong, distinct passwords and keep them in your password manager. Do not create employee Auth accounts.
3. Copy each account's **User UID**. In SQL Editor, replace the two placeholders, verify that each UID matches its email, and run this once for new memberships:

   ```sql
   insert into public.app_users (id, full_name, role, is_active) values
     ('<UID for hr@lukeexports.com>', 'Luke Exports HR', 'hr', true),
     ('<UID for dev@lukeexports.com>', 'Luke Exports Developer', 'dev', true);
   ```

   If a membership already exists, inspect it instead of running the insert again. Review any existing active Dev membership before changing it; the schema allows only one active Dev. Access follows the confirmed Auth user's UUID and active `app_users` role, **not** their email text, domain, or user-editable Auth metadata. Removing or disabling the membership blocks access at the next server check.

## 3. Create the Render service

1. Keep `roni2026/Luke-Exports` private. Grant Render's GitHub integration access to this repository only. In Render choose **New → Blueprint** for [`render.yaml`](render.yaml), or **New → Web Service** and copy its settings. Use branch `main`, an empty **Root Directory** (the repository root), the Node runtime, `NODE_VERSION=22.24.0`, and health check `/`.
2. Use these commands:

   ```text
   Build: pnpm install --frozen-lockfile --prod=false && pnpm build:render
   Start: pnpm start --hostname 0.0.0.0
   ```

   Let Render supply `PORT`. `pnpm build` is the offline Make/Vite build: it writes `dist`, not `.next`. The Render build runs tests, builds Next.js, and checks for `.next/BUILD_ID` before Render starts the app. Do not use Vite, set `NODE_ENV=development`, or add a second service. Auto-deploy is off in the blueprint. The free tier can sleep and is suitable for staging, not a production availability commitment.

   **Fix an existing service showing “Could not find a production build in the `.next` directory”:** In **Render → your service → Settings → Build & Deploy**, check the branch and root directory, replace both commands with the ones above, and save. If the service is managed by a Blueprint, sync the Blueprint so Render picks up `render.yaml`. Pushing the file alone doesn't change the settings of a manually created service. Choose **Manual Deploy → Clear build cache & deploy** and check that the build log shows `next build` completing before the start command runs.

   **Supabase can be set up after this first deploy.** With no Supabase variables, Next.js should build and start, and `/` should show “Staff sign-in is not configured.” This is expected. Follow sections 1–2 and add the variables below before testing sign-in.
3. In the Render service's **Environment** panel, add the four values below from the **same staging environment**, then save and deploy:

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | Supabase project HTTPS API URL, not a Postgres connection string. |
   | `SUPABASE_ANON_KEY` | Project `anon` key from Supabase **Settings → API Keys**. |
   | `SUPABASE_SERVICE_ROLE_KEY` | Project `service_role` key from the same project. Server only. |
   | `ENCRYPTION_KEY` | The existing app key if protected data is present. For an empty staging project, generate a new canonical Base64 key from 32 random bytes on a trusted machine (`openssl rand -base64 32`) and keep a secure backup. |

   Never put values in Git, chat, screenshots, client code, or `NEXT_PUBLIC_*`/`VITE_*` variables. Do not replace an existing encryption key to fix a sign-in issue.
4. In Supabase **Authentication → URL Configuration**, set **Site URL** to the exact Render HTTPS origin. Allow only exact URLs needed for Auth email flows; do not use a wildcard. The app provides password sign-in, not an in-app reset flow.

## 4. Verify staging before using real data

- Open the Render URL in a private browser window. One email/password form should appear. HR should land at `/roster`; Dev should see only the Developer console. The separate HR demo is fictional.
- Check wrong credentials, an unlisted confirmed test identity, and a disabled membership. Test that signed-out and Dev sessions cannot open `/roster`, `/leave`, `/attendance` or private file routes. Test direct Supabase RLS and Storage restrictions with the appropriate user session, **not** with the service-role key or SQL Editor. Check that HR cannot change roles or read Dev logs and that audit entries contain no passwords, tokens, emails, or employee data.
- With fictional data, complete a roster import, open an authorised private file, and verify persistence through reload. Walk through saved leave, attendance import and closeout, shifts, overtime and the [Phase 11 comp-off approval/cancellation runbook](supabase/review/phase-11.md).
- A healthy `/` or successful build proves only the service is responding. If sign-in fails, check Render's server variables and Supabase email confirmation and membership; if a saved screen fails, check the migration set. Use Render **Events → Deploy logs** for build errors. Rolling back Render code does not roll back Supabase data or migrations.

## Still pending for production

- **Acceptance and operations:** hosted end-to-end sign-off, backups with an isolated restore drill for Postgres and private file objects, secure recovery of the encryption key, and production monitoring and incident procedures. Use a separate production project/service only after sign-off. Do not point the staging service at production data.
- **Authentication operations:** owner-managed provisioning and deactivation work through Supabase; in-app password recovery, MFA enforcement and custom production email delivery are not implemented.
- **Business scope:** payroll, statutory deductions and returns, payslips and final settlement are not implemented. Leave policy automation, half-day bookings, and overnight/raw-punch attendance are not part of the saved workflow. The fictional demo is not a live dashboard.
