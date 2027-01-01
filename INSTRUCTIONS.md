# Luke Exports — staging deployment

This release is **for isolated staging only**. Vite opens directly into a simulated HR session. Next.js requires the server-side credentials and Phase 1 setup in the [staging runbook](supabase/review/phase-1.md); it fails closed without them. The signed-in HR workspace still uses invented staff and in-memory files. Do not add production secrets or employee data to this release.

## GitHub

1. Revoke any token pasted into chat: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → Delete. Review your security log. Use GitHub's application authorisation screens instead of sending another token.
2. Keep `roni2026/Luke-Exports` private. Authorise the Make and Render GitHub apps for this repository only. Review the integration branch, excluding all employee workbooks, credentials, database dumps and local environment files. Merge reviewed changes before deploying the default branch.

## Render preview

1. Sign into Render. Choose **New → Blueprint**, select the repository and the branch containing `render.yaml`. Review the proposed single Node web service before applying. No database, disk or extra worker is required for the demo.
2. Alternatively choose **New → Web Service** with repository root as the root directory. Copy `buildCommand` and `startCommand` from `render.yaml`, set `NODE_VERSION` as shown there and use `/` as the health check. Do not set `NODE_ENV=development` or override Render's `PORT`.
3. Wait for Live, open the HTTPS URL, and follow `SETUP.md` for fictional test cases. A healthy root page does not verify authentication or database access. Free services can sleep. Automatic deployment is disabled; use **Manual Deploy → Deploy latest commit** after reviewing updates.
4. If the build fails, inspect the first error under Events → Deploy logs. Check that the branch contains `pnpm-lock.yaml`, the Node version matches, and the build uses `build:next`, not the Vite build. Redeploy a known-good commit to roll back code. This does not restore data.

## Supabase staging — authentication and diagnostics only

1. Use a separate staging project without real data. In the Supabase Dashboard select New project, your organisation and an appropriate region. Store the database password privately. Verify the project selected in Make is the intended staging project.
2. In SQL Editor check `select to_regclass('public.app_users'), to_regclass('public.employees');`. If already installed **do not run schema.sql again**. On an empty staging project only, review and run your original schema once. Never paste a data dump. Later changes require reviewed migrations.
3. Authentication → Providers: enable email/password, disable public signups, anonymous access and unused providers. Create confirmed test users through Authentication → Users. Copy their UUIDs. In SQL Editor, replace both placeholders and run once for fresh accounts:

```sql
insert into public.app_users (id, full_name, role) values
  ('<HR UUID>', 'Test HR', 'hr'),
  ('<DEV UUID>', 'Test Developer', 'dev');
```

4. Keep employees out of Auth. Verify Storage buckets are private and inspect RLS for every table. Test denials for anonymous users, unlisted users and Dev attempting to read employee data. Test that HR cannot change roles, read logs or hard-delete employees. Do not assume the initial schema enforces all these restrictions.
5. Configure the server variables in `.env.example` through Render → Environment for isolated staging only, and set the exact HTTPS site URL in Supabase Auth. Before live rollout, finish encryption, private file handling, transactional saves and the business audit trail. Preserve existing encryption keys. Never expose service credentials to client bundles.
6. Configure Supabase managed backups with retention and point-in-time recovery suitable for the business. Separately back up private Storage objects and escrow encryption keys. Restore to an isolated project and verify file retrieval, balances, permissions and decryption before relying on backups.

Payroll rules, production email delivery, scheduled jobs, public certificate verification and live deployment are not configured by this blueprint.
