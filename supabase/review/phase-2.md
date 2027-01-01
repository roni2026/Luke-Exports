# Phase 2 staging checkpoint — saved staff roster

This checkpoint saves core Employee Master columns and reporting links in the
existing `employees` table. It adds an HR-only `/roster` workspace with search,
core profiles and the org chart. The HR landing page identifies the original
dashboard and its employee, leave and time workflows as fictional preview
screens. They do not share this roster.

## Setup and acceptance checks

1. Finish the hosted checks in [Phase 1](phase-1.md) against isolated staging.
   Do not use real employee records while the later security work is pending.
2. Apply only the [new roster migration](../migrations/20261231000200_phase_2_roster.sql)
   after the Phase 1 migration. It intentionally fails if existing employee codes
   differ only by leading/trailing spaces or case. Review any such conflicts
   instead of automatically merging records. Never rerun the original schema
   against an existing database.
3. Sign in as HR in Next.js. Choose **Open saved staff roster → Import Employee
   Master → Download sample .xlsx**. Preview the workbook. Check the counts,
   missing-field warnings, editable rows, and generated codes. Confirm, reload,
   and re-import the same workbook. The second preview should show updates and
   no new additions. Read the saved roster by searching from one character;
   use arrow keys and Enter to open a profile.
4. Map Production Manager to the fictional Operations Lead, then open an
   employee's org chart and click through to the manager and direct reports.
   Attempt to make someone their own manager or create a longer loop; the
   transaction should reject it. Import a new core row to add a person before
   assigning that person to a reporting label.
5. Try two signed-in HR browser tabs. After a save in one, a stale save from the
   other must ask for a reload. Verify signed-out and Dev users cannot load
   `/roster`, and that the Dev console shows event codes only, never roster rows,
   workbook names, or spreadsheet values.

This checkpoint accepts up to 250 rows per save and displays at most 1,000
employees. Existing status changes and separations belong to the lifecycle flow;
the core importer will not overwrite an existing status. Filled statutory,
bank and salary cells are blocked, not silently discarded. Encrypted storage
and duplicate checks for those fields, full profile tabs, and acceptance testing
with a sanitized copy of the real workbook are still pending.

Local verification: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`
loads the baseline only into a disposable, network-isolated Postgres container.
Run `node --experimental-strip-types --test tests/*.test.mjs` for workbook,
roster, leave and attendance logic. These checks do not replace testing hosted
Supabase Auth and Storage policies.
