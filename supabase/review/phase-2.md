# Phase 2 staging checkpoint — saved staff roster and encrypted fields

This checkpoint saves core Employee Master columns and reporting links in the
existing `employees` table. It adds an HR-only `/roster` workspace with search,
core profiles and the org chart. The HR landing page identifies the original
dashboard and its employee, leave and time workflows as fictional preview
screens. They do not share this roster.

## Setup and acceptance checks

1. Finish the hosted checks in [Phase 1](phase-1.md) against isolated staging.
   Do not use real employee records while the later security work is pending.
2. Apply the [roster migration](../migrations/20261231000200_phase_2_roster.sql)
   after Phase 1, then the [protected fields migration](../migrations/20261231000300_phase_2_private_master.sql).
   Skip any migration already applied. The roster migration intentionally fails if existing employee codes
   differ only by leading/trailing spaces or case. Review any such conflicts
   instead of automatically merging records. Never rerun the original schema
   against an existing database.
3. Set `ENCRYPTION_KEY` privately on the Next.js server. It must be canonical
   Base64 of 32 random bytes. For an empty isolated staging dataset only,
   generate one on your trusted machine (for example `openssl rand -base64 32`)
   and save it in your secret manager. Never copy it to Git, chat or a client-side
   variable. Do not change existing keys to make an import work.
4. Sign in as HR in Next.js. Choose **Open saved staff roster → Import Employee
   Master → Download sample .xlsx**. Preview the workbook. Check the counts,
   missing-field warnings, editable rows, and generated codes. Confirm, reload,
   and re-import the same workbook. The second preview should show updates and
   no new additions. Read the saved roster by searching from one character;
   use arrow keys and Enter to open a profile.
5. Open a profile and select **Statutory IDs**, **Bank**, or **Salary**. Verify
   that the sample account keeps its leading zeros. Make a second fictional
   workbook with a different salary effective date and confirm both revisions
   appear. Imported salaries are historical values only; this does not calculate payroll.
   Copy a sample account number to a different employee and verify the warning
   before approving the save. Back out or edit the worksheet to clear the confirmation.
6. Map Production Manager to the fictional Operations Lead, then open an
   employee's org chart and click through to the manager and direct reports.
   Attempt to make someone their own manager or create a longer loop; the
   transaction should reject it. Import a new core row to add a person before
   assigning that person to a reporting label.
7. Try two signed-in HR browser tabs. After a save in one, a stale save from the
   other must ask for a reload. Verify signed-out and Dev users cannot load
   `/roster`, and that the Dev console shows event codes only, never roster rows,
   workbook names, or spreadsheet values.

This checkpoint accepts up to 250 rows per save and displays at most 1,000
employees. Existing status changes and separations belong to the lifecycle flow;
the importer will not overwrite an existing status. New private fields use
authenticated field encryption on the server and keyed duplicate checks for PAN,
Aadhaar, UAN and account number. Values are not part of the searchable roster
payload. Core rows and private rows are committed together. Keep employee codes
stable; protected fields are bound to the code, field name, and for salary, the
effective date. Do not rename codes directly in SQL.

Existing statutory, bank and salary rows in the original tables are not read or
overwritten; they require a reviewed legacy migration with the existing format
and key. Duplicate checks cover imports in the new protected store, not the old
tables. Preserve the encryption key with your backup and restore plan.
Testing the actual workbook schema with a sanitized copy, hosted sign-in, and
the remaining module-specific profile tabs are still pending.

Local verification: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`
loads the baseline only into a disposable, network-isolated Postgres container.
Run `node --experimental-strip-types --test tests/*.test.mjs` for workbook,
roster, leave and attendance logic. These checks do not replace testing hosted
Supabase Auth and Storage policies.
