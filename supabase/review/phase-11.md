# Phase 11 staging checkpoint — comp-off redemption

On isolated staging with Phases 1–10 applied, review and apply only
[20261231001300_phase_11_comp_off_redemption.sql](../migrations/20261231001300_phase_11_comp_off_redemption.sql).
Do not rerun `schema.sql`. Use fictional staff and accounts only.

1. Following [Phase 10](phase-10.md), grant one half-day credit for a worked
   off date. In **Saved leave**, choose the employee and year, select
   **Comp-off**, and submit one whole-day request dated after that work date.
   It remains Pending without changing the balance. Approval must fail
   with only one half-day credit, or if the other credit was earned on or
   after the leave date.
2. Grant a second half-day credit earned before the leave date. Approve, then
   reload and confirm a one-day deduction. Once the leave date arrives, the
   daily attendance view should show Comp-off and the monthly report should
   count one leave day. Repeat with a full-day credit; when both options
   are available, a full-day credit is used first. Two HR tabs cannot use
   the same credit twice.
3. While the request is approved, try reversing a funding credit. It should
   fail. Cancel the approved request in an open attendance month, confirm
   the credits are unbooked again, then retry the reversal. Confirm that
   cancellation restores the exact credits used by the request.
4. Try approving over recorded work attendance, another approved leave
   booking, or in a closed attendance month. None should debit credits.
   Approve a completed month containing a comp-off booking and confirm the
   request can no longer be cancelled.
5. Verify regular leave balances and approvals still work, and Dev and
   signed-out users have no leave access.

Requests cover one whole calendar day at a time. Unused half-day credits
remain available across calendar years, without automatic expiry. There is
no change to standard leave credits, payroll, legacy records or the
fictional preview. The availability card reflects all years and includes
future approved bookings; approval checks the request date separately.
