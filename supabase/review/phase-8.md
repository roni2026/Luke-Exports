# Phase 8 staging checkpoint — shifts and weekly offs

On isolated staging with Phases 1–7 applied, apply only
[20261231001000_phase_8_shift_scheduling.sql](../migrations/20261231001000_phase_8_shift_scheduling.sql).
Do not rerun the original `schema.sql`. Use only fictional employees.

1. Sign in as HR and open **Saved attendance → Shift schedule**. Create a
   09:00–17:00 template with Sunday off, and a 22:00–06:00 template. Verify
   the overnight template says “next day”, and a duplicate name is rejected.
2. Assign the day shift starting today for an active fictional employee.
   Reload and confirm it under **Daily attendance → Planned**. Verify no
   attendance status was added. Check the following Sunday shows Weekly off.
3. On Sunday set a one-day override to the night shift, then check that Monday
   still uses the recurring shift. Remove the override and verify Sunday is off
   again. On a working day, try a one-day Day off override.
4. Schedule a later recurring change or select **No recurring shift from this
   date** to end the pattern. Remove that dated change and verify the preceding
   pattern returns. The previous history is retained for review. Changes are
   limited to active employees from today through 366 days ahead and not before
   joining. A former employee, past date or pre-joining date is not editable.
5. In two HR tabs, load the same employee, save in one tab, then try saving in
   the stale tab. It should fail and preserve the newer schedule. Dev and
   signed-out sessions cannot open `/attendance/schedule` or use its actions.
   Dev logs expose event codes, not shift names, hours or employee schedule values.

Legacy assignments take precedence and are shown as legacy; no baseline shift
rows are migrated or changed. A different joining date (including rehire) needs
a fresh assignment; old recurring changes remain listed, but are not reused.
Templates are immutable; create a new named template to change hours or weekly
offs. Schedules are advisory, independent of actual clock entries. Overnight
shift planning does not enable overnight attendance entry. Holiday calendars,
overtime, comp-off, and payroll calculations remain separate. The fictional
previews are unchanged.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original schema is loaded only into disposable, network-isolated Postgres.
