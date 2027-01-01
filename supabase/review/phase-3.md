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
## Private files and expiry alerts

After the lifecycle migration, apply the [private media migration](../migrations/20261231000500_phase_3_private_media.sql).
The baseline `photos` and `documents` buckets must already exist. Both stay private. Use fictional files:

1. Open a saved employee profile and find **Documents & photo**. Add a PDF or
   image and record an expiry date. Reload and verify the metadata and download.
   Copy the same app download URL into a signed-out window and try again as Dev;
   both must be denied. Direct bucket access must also remain denied.
2. Edit the expiry to 30, 60, or 90 days away. Open **Document alerts** and check
   the correct band, then click through to the employee. Past dates appear under
   **Expired**. A former employee’s documents remain in their profile but aren't
   included in active alerts. This is an in-app alert view, not scheduled email.
3. Save a JPEG, PNG or WebP portrait, then check the profile, search and org
   chart. Replace it and remove it; after removal the profile should show initials.
   Old full-size images and thumbnails are hidden as soon as the record changes.
   Storage deletion is attempted after the response and retried on subsequent
   file changes or via **Retry queued file cleanup**. Interrupted uploads are
   eligible for cleanup after 15 minutes. No cron is configured.
4. In staging Storage verify that old managed objects and their thumbnails
   disappear once cleanup has run. Legacy files are not served or deleted by
   these flows. New document downloads use an HR-authorized app endpoint, not a
   public link. PDFs and images are downloaded as attachments, not rendered inline.

Upload photos and documents from a saved profile, not inside the registration
wizard. Scheduled alerts, background cleanup, legacy media migration and
verification against hosted Supabase Storage are still pending.

Local check: `sh tests/verify-phase-1.sh /path/to/original-schema.sql --roster`.
The original travels only into a disposable Postgres container, not to a hosted project.
