# Phase 9 staging checkpoint — saved overtime

On isolated staging with Phases 1–8 applied, apply only
[20261231001100_phase_9_saved_overtime.sql](../migrations/20261231001100_phase_9_saved_overtime.sql).
Do not rerun `schema.sql`. Test with fictional staff only.

1. In **Saved attendance**, save a Present entry for a past date in an open
   month, with actual clocks 09:00–19:00. Open **Overtime**, record
   16:30–18:15 with a fictional reason, then reload. The register should show
   105 minutes (1h 45m) in the date and month totals. Edit the end to 18:00
   and check the resulting 90 minutes; it must not create a second entry.
2. Try a time outside the saved clocks, a reversed interval, or a record on
   a day without paired actual clocks. Each should fail. Try editing the
   daily clock-out to 16:00, undoing attendance, or approving overlapping
   leave while overtime remains. These changes should be rejected without
   changing attendance, leave, or overtime.
3. In two HR tabs, load the same day. Save overtime in one, then try changing
   it in the stale tab. Reload and verify the first save remains. Remove the
   entry and verify the date and month totals decrease but attendance remains.
4. Record overtime in a completed month. Approve that month in **Monthly
   attendance**; an older month review must reload if overtime changed.
   Check the register is now read-only and that a stale tab cannot remove
   or edit the entry. Lock the month and verify the overtime totals persist.
5. Confirm Dev and signed-out users cannot access `/attendance/overtime` or
   its actions. Dev logs should show event codes without time ranges, reasons,
   or employee data.

One same-day interval per employee and work date is supported. It must fall
inside saved actual clock times on a Present or Half day entry, with no approved
leave or legacy time conflict. Overtime is manually reviewed and recorded;
there is no automatic inference from shifts, rates, payment workflow, comp-off,
overnight attendance or bulk import. Overtime remains in its own register
rather than in the monthly attendance XLSX. Fictional previews remain unchanged.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The baseline is applied only to disposable, network-isolated Postgres.
