# Shwe & Mya Apps Script snapshot and runtime checks

Date: 2026-12-19

The companion file `AppsScript_Test_And_Snapshot.gs` contains:
- A guarded helper to add only the approved Orders column T header, after checking the exact existing A:S schema.
- A production invoice PDF test that writes only a fixed test PDF to the R2 `test-invoices/` prefix.
- Read-only Meta Page token/permission and webhook challenge checks.
- Telegram bot group-admin and optional current-member checks.

## Installation and run order

1. Add `AppsScript_Test_And_Snapshot.gs` as a new file in the existing Apps Script project.
2. Install the matching updated `Invoice.gs` from the companion patch package so invoice generation reads only Orders column T.
3. Save and deploy a new Apps Script version.
4. Run `checkShweMyaProductionConfig()`. It logs booleans only, never secret values.
5. Run `ensureOrderLineSnapshotColumnT()`. It validates A:S, refuses mismatches or non-empty T data, and adds only T1 = `Order Line Snapshot JSON`.
6. Run `testProductionInvoiceWorkerPdf()`. It authenticates with `APPS_SCRIPT_WEBHOOK_SECRET`, not `HANDOVER_WEBHOOK_SECRET`. It writes only `test-invoices/test-invoice-003.pdf` in R2; no Sheet write or Messenger send.
7. Run `testProductionMetaToken()` and `testTelegramBotStaffGroupAccess()`.
8. Run `testProductionMetaWebhookVerification()` only if the matching `META_VERIFY_TOKEN` is also configured in Script Properties. Otherwise use the Meta Developer Dashboard.
9. To test a non-admin current group member, set `TEST_STAFF_USER_ID` to that member's numeric Telegram ID and run `testTelegramStaffMemberAccess()`.

## Safety and limitations

- Do not paste or log any token or secret value.
- The PDF test uses fixed sample data and does not touch Google Sheets or Messenger.
- Do not use a real customer order for tests.
- Meta webhook POST/signature relay, payment screenshot forwarding, and Telegram Confirm/Reject still require a controlled test Page/account and a test Payment row.
- The product image path still requires Drive OAuth re-authentication and a verified private-image-to-Messenger attachment method. Do not make Drive files public.
- Publishing the Botpress agent is out of scope; keep the agent in Draft until all tests pass and the owner separately approves publication.
