# Integration plan and blockers

## Development Bot state

A separate Botpress development copy exists and is named **Shwe & Mya Development Assistant**.

Verified on 2026-12-19:
- Google Sheets integration is installed and reports `liveStatus: connected`.
- Read actions `getSelectedSpreadsheets`, `getAllSheetsInSpreadsheet`, `getValues`, and `findRows` are enabled and pass readiness checks.
- Those checks were not executions; no actual spreadsheet data read has yet been verified in this workflow.
- Messenger and Telegram channels remain configured-but-disabled. Their published channel definitions are missing.
- Messenger integration actions being ready does not mean Messenger can receive or send customer messages.
- Telegram action inventory currently exposes typing indicators only, not a send-message action.

## Existing Cloudflare invoice Workers

Read-only Cloudflare inspection on 2026-12-19 confirms both deployed Workers exist:
- Production: `shwe-mya-invoice`, with Browser Rendering and R2 bucket `shwe-mya-invoices`.
- Test: `shwe-mya-invoice-test`, with Browser Rendering and R2 bucket `shwe-mya-invoices-test`.

Both contain PDF generation, R2 storage, Messenger attachment sending, a test PDF route, and Meta webhook handling. The production Worker additionally has an Apps Script webhook URL binding; the test Worker does not.

Important remaining invoice gaps:
- The existing PDF endpoint accepts caller-supplied item lines and `paymentStatus` / `verifiedBy` / `verifiedAt` fields. It does not independently verify the Payments sheet.
- It does not validate that invoice line items and totals came from the immutable Orders column T snapshot.
- Therefore PDF generation and Messenger send code exist, but the complete trusted invoice workflow is not proven or connected end-to-end.
- Messenger sending includes a 24-hour window check, token/permission checks, R2 metadata checks, and a delivery marker to block duplicate/uncertain sends.
- No Worker route was invoked and no test PDF/R2 object was created in this audit because the endpoint requires its API secret. No Worker code, binding, secret, or deployment was changed.

## Safe implementation sequence

1. Link this repository to the existing Development Bot through the ADK Dev Console/CLI. This should generate the local development dependency metadata and exact integration action types; do not create another bot.
2. Confirm the selected spreadsheet is the intended approved source. The user's existing Production Sheet is the business source of truth, but do not read it from the Development Bot until its selection and explicit read scope are confirmed.
3. Inspect the exact Google Sheets action input/output types generated for `getValues`. Botpress ADK exposes installed integration actions through its `actions` API, but the current repository has no generated dependency types. Do not guess the integration namespace or function signature.
4. Bind the `GoogleSheetsReadClient` in `src/adapters/googleSheetsReaders.ts` to the verified action. The adapter itself is implemented and accepts only a read function; it has no write capability.
5. Run the adapter smoke tests and full-repository typecheck/build in the linked ADK environment. Then execute read-only Products A:M and Delivery Rate A:F checks against the confirmed spreadsheet.
6. Validate exact SKU, Product Name partial search, Category fallback only after a successful zero-row name result, row mapping, currency, stock, promotion, expiry, and delivery calculations.
7. Implement Orders A:T append adapter with idempotency in an approved test environment, leaving Order ID, Customer ID, and Telegram/User ID blank for staff. Preserve the immutable snapshot in T.
8. Implement Payments persistence and staff-only verification. A screenshot alone is never Paid; do not run Test Payment or staff Confirm/Reject tests.
9. Connect the existing invoice Worker to a trusted invoice payload builder that reads only Orders column T and a staff-verified PaymentRecord. Make the Worker independently validate the signed/authorized snapshot-derived payload before PDF creation; do not trust free-form customer-supplied payment fields.
10. Verify PDF generation and R2 storage using only the test Worker and test R2 bucket. Then test Messenger attachment delivery only with an authorized test Page/account and test PSID, respecting the 24-hour messaging window.
11. Implement Telegram staff notification through an approved sender route. Test only a harmless staff-group notification; payload for handover remains exactly `{"event":"human_handover"}`, one attempt, no customer data, no retry.

## ADK source linkage

The repository currently has no `agent.json` or `agent.local.json`. It has not been linked using `adk dev`. Botpress ADK v2 requires Node.js 22+ and a supported package manager; the CLI or Dev Console must establish the development target and local project link.

Official references:
- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/

## Cost and production boundaries

- No GitHub Actions, Codespaces, dependency installation, full build, Cloudflare deployment, or Botpress publish/deploy have been run.
- No Production Sheet read or write.
- No Messenger or Telegram message.
- No Telegram Test Payment or staff Confirm/Reject test.
- The existing production agent remains untouched.
- Do not create another Botpress bot while the Free quota is full.
