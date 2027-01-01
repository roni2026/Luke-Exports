# Phase 10 staging checkpoint — comp-off credits

On isolated staging with Phases 1–9 applied, review and apply only
[20261231001200_phase_10_comp_off.sql](../migrations/20261231001200_phase_10_comp_off.sql).
Do not rerun `schema.sql`. Use fictional staff and accounts only.

1. In **Shift schedule**, create a recurring schedule with a weekly off, or
   set a one-day **Off** override for a fictional employee. Scheduling is
   prospective: use today after the fictional clock-out has passed, or set
   up a future test date and return on that date. Use an open month.
2. Save **Present** or **Half day** attendance with paired actual clocks for
   the off date. Open **Comp-off**, select the employee, record a half-day
   credit with a fictional reason, then reload. Confirm the register and
   active totals show 0.5 days. The existing leave balance must not change.
3. Try the same employee/date from two HR tabs loaded before granting:
   the second grant must fail. Also check blocked grant attempts with no
   saved off schedule, missing clocks, or existing overtime. With an active
   credit, try recording overtime, undoing the supporting attendance,
   approving overlapping leave, or turning today's off date into a workday.
   Each attempt should leave the existing credit intact.
4. Enter a reversal reason and reverse the credit. Confirm the history
   retains the original grant and reversal reason, but the active total is
   zero. Grant a replacement full-day credit and check that it counts once.
5. For a completed month with an active test credit, approve and lock the
   attendance month. Confirm read-only behavior, including in a stale HR
   tab. A month review opened before a grant or reversal must reload.
6. Confirm Dev and signed-out users cannot open `/attendance/comp-off` or
   mutate credits. Dev audit logs should show fixed event codes, not employee
   data or reasons.

The register records earned credits and their reversals, not leave available
to book. There is no automatic earning, expiry, redemption, payroll posting,
or migration of legacy records. A worked off date is an effective recurring
weekly off or a saved one-day Off override, not an inferred holiday.

Local verification: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`
uses disposable, network-isolated Postgres only.
