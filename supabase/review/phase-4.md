# Phase 4 staging checkpoint — saved leave

On isolated staging with Phases 1–3 already applied, review and apply only
[20261231000600_phase_4_saved_leave.sql](../migrations/20261231000600_phase_4_saved_leave.sql).
Do not rerun `schema.sql` or deploy to production. Use fictional records.

1. Sign in as HR, open **Saved staff roster → Saved leave**, select an active
   fictional employee and the calendar year. A new employee starts with zero
   credited days. Add a 2.5-day Casual leave credit effective before the request.
2. Record a two-day request in the same year. Reload and verify it is Pending
   and the balance is unchanged. Try an overlapping request of another type;
   it should be rejected. Approve the original and verify 2 days booked and 0.5
   unbooked. Cancel it, reload, and verify the balance and decision history.
3. Try approving a request with no credits, or with a credit effective only
   after the requested days. Both must fail without changing the request.
   In a second HR tab, try rejecting a request already approved in the first;
   the stale action should not overwrite the approval.
4. Verify former employees are visible but cannot receive new credits or
   requests. Dev and signed-out users should not be able to open `/leave` or
   change records. Dev audit entries should contain event codes, not names,
   reasons, balance values or leave dates.
5. If staging has an employee-year with legacy leave balances or records, the
   saved leave desk should warn and refuse new credits, bookings and approvals
   for that year. No original leave data is converted or overwritten.

This checkpoint supports manual Casual, Sick, and Earned leave credits, and
whole calendar days (including weekends/holidays) within one calendar year.
Credits can be entered in half-day increments. Annual accrual, carry-forward,
half-day requests, comp-off, credit reversals, and attendance/payroll integration
are not enabled. The Vite and root Next.js previews continue to use fictional
in-memory leave and attendance data. Verify company leave rules before rollout.

Local test: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The script applies SQL only inside a disposable and network-isolated Postgres
container. It validates RPC grants and behaviour, not hosted Supabase Auth.
