# Luke Exports — offline preview

The Make/Vite walkthrough below uses fictional records, does not accept credentials, and clears changes on refresh. The separate Next.js service uses Supabase Auth and has saved staff, leave, and attendance screens. See the [Render and Supabase deployment guide](INSTRUCTIONS.md) to set up isolated staging.

## Try the interface

1. In Home, select a teammate or an event. Press Escape to close the details. Try the Today / Yesterday selector in Attendance and compare the breakdown with the list.
2. Press Ctrl+K or Command+K, type a letter, use the arrow keys, then Enter. Try the same search with `EMP102`.
3. Open the bell, mark notifications read, and check that both unread marks disappear. Change the sample name under Settings and apply. Narrow the window to check the stacked layout; swipe the navigation row to reach Settings.
4. Choose **Sign out** below the portrait, then **Open preview** to return. There is no role selector. To try real sign-in or the Dev console, use the Next.js staging service with an owner-provisioned account.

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

For account setup, migrations, server variables and the staging access checks, use the [deployment guide](INSTRUCTIONS.md).
