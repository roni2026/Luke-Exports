# Phase 5 staging checkpoint — daily attendance

On isolated staging with Phases 1–4 applied, review and apply only
[20261231000700_phase_5_daily_attendance.sql](../migrations/20261231000700_phase_5_daily_attendance.sql).
Do not rerun `schema.sql`. Deploy the matching app revision and use only fictional staff.

1. Sign in as HR and open **Saved staff roster → Saved attendance**. Select a
   day and save a manual Present entry. Enter either both same-day 24-hour
   times or no times. Reload, then search by code and verify the entry.
2. Download the daily Excel template. Enter a known employee's status and
   leave the unused rows blank. Choose the workbook and review the rows;
   reload before saving to confirm the review was local only.
3. Fill two valid rows, including an update to the manual entry. Review and
   save the batch, then reload to check both changes. Undo the latest batch and
   verify that the manual value is restored and the new row is removed.
   An identical reimport with no changed rows should not replace the undo target.
4. Try a duplicate employee, a row with a different date, and a row with
   an invalid pair of times. Each blocks saving the workbook. In two HR
   sessions, load the same day, make a change in one and attempt to save or
   undo from the stale view in the other. The newer records should survive.
5. Approve a saved leave request covering the day. Reload attendance and
   verify the leave label replaces the attendance status in the view. Confirm
   no additional leave debit, then cancel the leave and check that the prior
   attendance becomes visible again. Approved leave and legacy records block
   new attendance writes on those days. Legacy entries are not copied.
6. Confirm `/attendance` and its server actions deny Dev and signed-out
   users. In the Dev logs, check for event codes without workbook names,
   attendance values or employee remarks.

The Excel import reads a single sheet in the browser and saves at most 500
validated rows for one date. No source workbook is uploaded or retained. Undo
is available for the latest changed batch per day only. Month grids,
multi-date uploads, shift/holiday schedules, overnight shifts, overtime,
comp-off, period locks, and payroll integration are outside this checkpoint.
Vite and the root Next.js demo still use the original fictional preview.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original schema is loaded only in disposable, network-isolated Postgres.
