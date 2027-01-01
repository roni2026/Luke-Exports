# Phase 6 staging checkpoint — monthly attendance closeout

On isolated staging with Phases 1–5 applied, review and apply only
[20261231000800_phase_6_attendance_closeout.sql](../migrations/20261231000800_phase_6_attendance_closeout.sql).
Do not rerun `schema.sql`. Use fictional staff and a completed calendar month.

1. Record a Present day and a Half day for the selected month. For one of
   those days, approve saved leave. Open **Saved attendance → Monthly attendance**.
   Verify one category per employee-day, with leave taking precedence. Check
   search, totals for matching employees, and that the full XLSX includes all
   employees with reportable records, even with a filter applied.
2. Open the report in two HR sessions. In one, modify daily attendance or
   approve leave. In the stale session, approval should fail and request a
   reload. Review the updated report. The current month, empty months, and
   months with legacy attendance, approved legacy leave, or an approved/locked
   legacy payroll run cannot be approved. Legacy data is not changed or imported.
3. Approve a completed month. Reload and verify the frozen report and approval
   timestamp. Open a day in that month: manual entry, Excel import and undo
   should be unavailable. Also test a session that already had the daily page
   open when the month was approved: its save and undo must be rejected.
4. Try cancelling approved leave or approving pending leave for that month
   (including a request spanning an open and a closed month). The entire
   decision must fail and the leave status and balances must remain unchanged.
5. Lock the approved month. Reload and export the report; it should have the
   same totals and now be marked Locked. Dev and signed-out sessions must not
   be able to open `/attendance/month` or use its actions. Audit entries
   contain closeout event codes, not employee names or report contents.

Approval already freezes the month; locking records the final sign-off.
There is no reopen or post-close correction workflow in this checkpoint.
Unrecorded days are not inferred, and weekend and holiday counts reflect
saved statuses only. Month-grid import, shifts, overtime, comp-off and payroll
processing are not enabled by this release. The fictional previews are unchanged.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original schema is loaded only into disposable, network-isolated Postgres.
