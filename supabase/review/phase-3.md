# Phase 3 staging checkpoint — employee lifecycle

The saved roster now supports registration drafts, confirmation, transfers,
promotions, separation, rehire and onboarding/exit checklists. These changes are
separate from the fictional dashboard. The Dev console records event codes;
only HR can open employee history, including separation reasons and remarks.

## Test on isolated staging

1. Verify [Phase 1](phase-1.md) and [Phase 2](phase-2.md) first. Apply only the
   [new lifecycle migration](../migrations/20261231000400_phase_3_lifecycle.sql)
   after the previous migrations. The checklist index requires existing items
   to be unique per employee and checklist type. Review any duplicates before
   applying this migration. Never rerun the original schema against staging
   or production.
2. Sign into Next.js as HR. Import a fictional manager if the saved roster is
   empty. Select **Saved staff roster → Register employee**, enter a name,
   choose **Save draft**, and reload. Use **Directory → Registration drafts**
   to resume. Drafts stay out of active search. Finish the required fields,
   choose an active manager, review, and confirm. Verify that the same code
   moves to Active and the encrypted fields open only in the HR profile.
3. In a profile, check an onboarding item, reload, then uncheck it. Record a
   transfer and a promotion and confirm the old and new values in history.
   Attempt a promotion with no change to title or grade and verify rejection.
4. Separate a fictional manager with direct reports. Enter the last working day,
   reason and remarks. Try a replacement who reports to that manager to ensure a
   circular reassignment fails without changing records. Choose an unrelated active
   replacement, confirm, and find the retained record under **Former Employees**.
   The org chart and active search should exclude the separated employee.
5. Rehire the former employee with a date after the recorded last working day;
   verify that history preserves the prior dates and onboarding starts again.
   Try the same actions as Dev or without a session and verify they are denied.

Registration, checklist and employment changes use the saved roster's stale
version check. Separation marks the employee Left; it does not delete records.
Historical dates are recorded, but this checkpoint does not schedule future
events, run final settlement, or update the offline attendance preview.
Private document uploads, photos and expiry/notification integration are next;
don't use the fictional file tools for real records.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original travels only into a disposable Postgres container, not to a hosted project.
