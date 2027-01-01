# PeopleDesk — offline preview and Phase 1 staging

**Not a production system.** The Make/Vite walkthrough below is an offline preview with generated portraits and fictional records. Its HR and Dev switch and session log do not authenticate anyone. Next.js instead uses the [Phase 1 staging sign-in and diagnostics](supabase/review/phase-1.md). Neither mode persists the HR workspace's employee records. Use fictional data only.

## Try the interface

1. In Home, select a teammate or an event. Press Escape to close the details. Try the Today / Yesterday selector in Attendance and compare the breakdown with the list.
2. Press Ctrl+K or Command+K, type a letter, use the arrow keys, then Enter. Try the same search with `EMP102`.
3. Open the bell, mark notifications read, and check that both unread marks disappear. Change the sample name under Settings and apply. Narrow the window to check the stacked layout; swipe the navigation row to reach Settings.
4. Choose **Sign out** below the portrait. Select **Dev → Preview as Dev**. Filter the session log, add a test error, and download JSON. No query contents, branding values or credentials should appear. All entries disappear on reload.

## Employee Master walkthrough

1. Open **Directory → Import employees → Download sample .xlsx**. Use only fictional records. ExcelJS reads the workbook in the browser. Nothing is uploaded to a database. Use text cells for identifiers: zeros and digits already lost to Excel's numeric rounding cannot be restored.
2. Choose the sample. Check the missing ID, duplicate account and monthly CTC warnings. Use the pencil to review fields or correct a value, then **Update preview**. The first 50 core columns in the supplied workbook are supported, plus optional contact fields. Later tax, benefits, loan and leave columns are not imported. Use ISO dates or DD/MM/YYYY.
3. Confirm the import. Choose **Maya Joseph** for **Production Manager**, then **Save mappings**. For a negative test, first choose Devika Kumar, who reports to that label: saving must be rejected. You can leave a value unmapped or create a preview manager with **Add person**.
4. Search for Devika, open her profile, check **Bank** and **History**, and select **View org chart**. Select Maya to see both direct reports. The QR on the printable card encodes the employee code only. Later-phase tabs show only available data. Attendance and other home widgets are still sample data.
5. Re-import the unchanged sample. Expect three updates, zero additions. Always check matched codes before confirming; blank cells in supplied columns replace previous values. Use a stable, explicit code for name changes or ambiguous identities. Leaving the import or mapping screen discards unconfirmed edits. Refresh or sign out to clear imported records.

## Employee management walkthrough

1. Select **Register employee** from Home. Enter a fictional name, choose **Save draft**, then open the draft in **Directory → Drafts**. Drafts are excluded from active search. Use the generated employee code to tell similarly named drafts apart.
2. Try a DOB under 18, then correct it. Check that PF and ESI require their joining dates when applicable, and that bank transfer requires the account number, IFSC and holder. Use **Cash** if not testing bank details. Enter a positive annual CTC; no contributions or tax rates are calculated.
3. Add a fictional document with an expiry within 30 days, and a test photo. Review, then confirm. Check **Documents & Visa**, the bell and the home expiry card. Click the profile camera to replace or remove the portrait. **Birthdays → View all** includes a calendar and missing-DOB filter.
4. In **Employment**, try a transfer and promotion and check **History**. On an employee who manages others, choose **Remove employee**, enter a past last working day and reason, then choose a replacement outside their reporting chain. Review and confirm. Check **Separated** and **Directory → Former Employees**, export the filtered results, and try **Rehire** with a later joining date. Employment changes take effect immediately, not on a future schedule.
5. Documents, images, drafts and all changes live in this tab only. Navigation away from an unsaved form discards its edits. Refresh, sign out or inactivity logout clears session data. No Supabase upload, private storage, email, payroll or final settlement processing is performed. Use synthetic files only.

## Leave and attendance walkthrough

1. **Leave → Types & policies** controls paid/unpaid classification, annual accrual and carry limits, leave codes, and optional pending-off expiry. Sample employees have fictional credits; imported and registered employees start without credits. Under **Balances**, select an employee and **Adjust balance** to post opening, accrual, carry or manual pending-off adjustments with a reason. These are manual entries, not scheduled accruals.
2. **Apply for leave** for a sample employee on a future date without attendance. Check the clash warning for holidays or department overlaps. Submit, approve, check **Leave Planner** and the balance as of the leave date, then cancel. The preview counts inclusive calendar days, with return on the following date, and uses calendar-year credits. Confirm real policies before live use.
3. In **Time**, select a past working day before yesterday (today and yesterday already contain sample entries). Try bulk entry or choose **Upload attendance → Download template**. The template contains Attendance and Overtime. Fill in just the first employee's status as `P`, with `09:00` and `18:00` times. Use HH:mm on the same date; overnight shifts and raw biometric punch pairing are not supported. Leave unused rows blank.
4. Upload the .xlsx, check mappings, and preview. For a grid, select the correct month using the date picker and put day numbers or dates in the first row alongside the employee code header. The template expects employee codes, not names alone. Use a duplicate row to check errors, remove it and save. Compare **Time → Calendar**, the employee's Attendance tab, and **History**. Re-uploading identical data should show zero changes. Undo from History; overlapping later corrections must be undone first.
5. On a scheduled weekly off, select Half day and **Worked off day**. Use **+ OT / off**, enter hours, a reason, and **Pending off**. Save, then look at the profile's Leave balance and history. To change the choice use the Overtime tab in a day correction; choose Remove to clear previously saved overtime. The sample General shift has Sundays off. Only fixed national holidays are currently checked.
6. **Time → Shifts & codes** lets you change assignments, weekly offs and import codes, and simulate closing a payroll month. Corrections require a reason; closed periods also require consent and show the next open month in History. These are non-monetary inputs only. This preview does not run payroll, calculate deductions, create payslips or perform a Supabase transaction.
7. The active draft, upload originals, saved changes and undo history live in memory only. Use synthetic data. Refresh or sign out to reset.

Run the offline data tests with `node --experimental-strip-types --test tests/*.test.mjs`.

## Prepare a Supabase test project

1. Use a dedicated **staging** project with no personal data. If the existing project contains employee data, do not connect it to Make. Create a separate project at supabase.com, select an appropriate India region, and keep the database password in your password manager.
2. In **Authentication → Sign In / Providers**, enable email/password, disable new user sign-ups and anonymous sign-ins, and leave other providers disabled. Save. Do not create employee accounts.
3. The supplied `schema.sql` was used as a field reference, not executed. Keep the original privately. Before backend work, check that staging matches the schema and contains no personal records.
4. Do not re-run the original SQL on an existing database. Check the [Phase 1 migration](supabase/migrations/20261231000100_phase_1_access.sql) against the existing columns, constraints, grants, functions, policies and private bucket rules. No migration is applied by the app.
5. Follow the [staging runbook](supabase/review/phase-1.md) to create test identities for HR, one developer and an unlisted user. Enrol the listed accounts as the database owner. Never make the role depend on user-editable metadata.
6. Before live use, verify that anonymous and unlisted accounts have no data access, HR cannot change roles or read Dev logs, Dev cannot read employee records or exports, and neither role can update/delete audit records. Test both direct Supabase access and the Next.js endpoints, including a revoked session. Confirm failed logins and denied requests produce safe diagnostics. These are **pending acceptance checks**, not results.

## Next.js and Render

The Make canvas runs Vite. The Next.js App Router at `src/app/page.tsx` requires sign-in to mount the fictional HR workspace or the Dev log view. Only Next.js is intended for Render. No external service is required to build either version; Next.js fails closed at runtime without server configuration.

1. Use Node.js 22.24+ and pnpm 10. Install with `pnpm install --frozen-lockfile`. Run `pnpm build:next` with no development `NODE_ENV` override. `pnpm build` checks the Make frontend only.
2. Keep `.env.example` blank in Git. For the eventual server, create `.env.local` only on a trusted local machine. Get the project URL and anon key from Supabase's **Connect** dialog and the service role key from **Settings → API Keys**. Store the service role and encryption keys as server secrets only. Do not post them in chat or configure them in the preview. Preserve the existing encryption key and format if encrypted data already exists; generating a replacement could make it unreadable.
3. **Wait for real authentication, RLS and the deployment phase before publishing.** In Render, choose **New → Web Service**, connect the private repository, select Node and an appropriate region, and use `pnpm install --frozen-lockfile && pnpm build:next` as the build command and `pnpm start` as the start command. Let Render provide `PORT`. Do not deploy a second Vite service.
4. At deployment time, configure secrets through the service's Environment panel. Never prefix secrets with `NEXT_PUBLIC_` or `VITE_`. Set the Supabase Auth site URL to the service's HTTPS address, restrict redirect URLs, and repeat the access checks in staging before production.

No payroll rates, statutory rules or regional festival dates have been assumed. Leave and payroll calculation tests belong with those modules after policy confirmation.
