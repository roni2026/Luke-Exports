# Phase 7 staging checkpoint — attendance month-grid import

On isolated staging with Phases 1–6 applied, apply only the new
[20261231000900_phase_7_attendance_grid.sql](../migrations/20261231000900_phase_7_attendance_grid.sql).
Do not rerun `schema.sql`. Test only with fictional employees.

1. Sign in as HR. Open **Saved attendance → Month-grid import** and choose an
   open month. Download its workbook. Fill two date columns on a known employee's
   row, using `P`, `A`, `HD`, `WO`, `H` or the full status names. Leave unused
   cells blank. Reopen the workbook in the app and verify the before/after review.
2. Save the reviewed cells. Open both dates in **Daily attendance** and check
   the monthly totals. New or changed statuses are saved as one transaction.
   Undo is per day, using that day's **Undo latest batch** while the grid's
   changes are still the most recent batch for that date.
3. Try a duplicate employee row, wrong-month workbook, unsupported status,
   future date, or formula. Verify it cannot be saved. In a workbook that
   updates two days, try setting an absence where clock times are already
   recorded or entering attendance over approved leave or a legacy record.
   Verify the entire workbook is blocked. Changing Present to Half day should
   retain the saved times and remarks.
4. Review a valid workbook, then in a second HR session make a daily edit
   for that month or close the month. The first session's save must fail
   without updating any date. Approved and locked months are read-only.
5. Confirm Dev and signed-out sessions cannot open `/attendance/grid` or call
   its actions. Check that Dev audit entries contain only per-day event codes,
   not workbook names, remarks or attendance values.

The grid supports one calendar month, up to 1,000 filled cells and 500 per day.
Only validated statuses are sent to the server; the original workbook stays in
the browser. The grid does not import clock times, remarks, leave, shifts,
overtime or comp-off, and it does not write to older attendance tables.
The fictional previews are unchanged.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original schema is loaded only into disposable, network-isolated Postgres.
