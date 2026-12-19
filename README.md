# Shwe & Mya Botpress ADK source

This repository contains a source reconstruction and implementation adapters for the Shwe & Mya Botpress Draft. It is **not yet validated as a complete runnable ADK project** and does not replace the existing production agent.

## Current implementation

- Development Bot: **Shwe & Mya Development Assistant**.
- Google Sheets integration: installed and connected. Read-only data reads have now been executed in Development Preview against the single approved Production spreadsheet.
- `src/adapters/googleSheetsReaders.ts`: read-only Products A:M and Delivery Rate A:F adapters; explicit `majorDimension: "ROWS"`; trailing blank Expire Date M is treated as blank rather than a malformed row.
- `src/adapters/botpressGoogleSheets.ts`: binds read-only `getValues` through `actions.gsheets.getValues`.
- `src/adapters/googleSheetsTransactions.ts`: Orders A:T one-shot append adapter, Orders column T snapshot reader, and read-only Payments lookup adapter.
- `src/adapters/botpressGoogleSheetsTransactions.ts`: binds `findRows` and `appendValues` through the Google Sheets integration. The `findRows` input/output shape was verified with a read-only exact-SKU test. `appendValues` has not been executed.
- `src/ports/paymentStore.ts` and `src/ports/invoiceData.ts`: payment and immutable invoice-data contracts.
- `src/services/verifiedInvoice.ts`: builds invoice content only when the Orders T snapshot and matching staff-verified Paid payment record pass validation.
- Domain logic preserves Product Name first, Category fallback only after a completed zero-match Product Name scan, exact SKU matching, stock/currency/promotion/expiry validation, immutable Orders T snapshots, and delivery rules.
- `tests/adapters.test.cjs`, `tsconfig.test.json`, and `scripts/test-adapters.sh`: isolated offline adapter test suite; run with `npm run test:adapters` after installing the repository dependencies.

## Verified against the connected Development Bot

- Selected spreadsheet identity matched the approved Product Catalog spreadsheet.
- Products Product Name partial search and exact SKU lookup succeeded.
- Exact `findRows` lookup for SKU `SM-064` returned one match at row 66.
- Category fallback after a completed zero-match Product Name search returned category candidates for the test keyword. A prior Preview response rendered raw JSON; the Development Preview playbook has since been corrected to require plain Burmese text, but this formatting fix has not yet been re-tested.
- The test product row had blank Promotion H, Weight K and Expire Date M. The playbook now blocks unverified price/expiry availability claims and routes the production customer workflow to staff.
- Delivery Rate contains an active Japan-to-Yangon route at ¥800/kg. The delivery domain no longer treats this confirmed route as a demo-only rate.
- Orders A:T header mapping and Payments A:Q header mapping were read. No Orders or Payments transaction rows were read.

## Important remaining gaps

- The repository is not yet linked to the existing Development Bot through ADK Dev Console/CLI. Runtime action bindings therefore have not been exercised from the ADK source runtime.
- The Orders append action has not been executed. No Production Sheet cell has been written.
- Payment rows have not been read; no payment status has been changed. Staff Confirm/Reject and Telegram Test Payment remain explicitly untested.
- The invoice source gate exists in ADK source, but the deployed Cloudflare Worker still accepts caller-supplied invoice lines/payment fields and does not independently verify Orders column T and the Payments sheet. The test Worker `/invoice` route has the same trust gap; do not use it for real invoices.
- Test Worker `/test/pdf` and R2 E2E remain untested. The route requires the Worker API secret (`X-API-Key` or Bearer); the secret value is not exposed to this runtime. The test Worker has a separate test R2 bucket and no Production Apps Script URL binding.
- Google Drive product image customer-accessibility and Messenger image attachment delivery are not verified. No Drive sharing permissions were changed.
- The user confirmed there is no separate Test Facebook Page; only the Production Page is connected in Botpress. The user authorized test messages to The Ei Aung Test Account only; no other customer conversations may receive test messages. Development Messenger remains configured-but-disabled and Production Messenger has no published agent. Do not publish/enable the Production Bot for isolated testing because it could affect all customer conversations. No outbound Messenger message was sent.
- One harmless Production Draft Preview handover test opened a Desk ticket. Conversation trace did not expose tool-call results, so Telegram notification delivery could not be confirmed. No retry was made.
- Full-repository typecheck, ADK build and ADK runtime tests have not been run. The isolated adapter harness passed; the committed `test:adapters` script itself has not yet been run against a complete dependency installation. The repository has `agent.config.ts` but no `agent.json`, no lockfile and no checked-in GitHub Actions workflow; dependencies are `latest`. The repository is not linked to the existing Development Bot.

## Safety and cost controls

- No Production Sheet writes, payment changes, customer orders, invoices, Messenger outbound messages, or Drive permission changes.
- No Telegram Test Payment or staff Confirm/Reject test.
- No Botpress publish/deploy, Cloudflare deployment, GitHub Actions, or Codespaces.
- The existing production agent remains unpublished/unmodified by deployment. Product Inquiry draft safety rules were updated only in Draft.
- Do not create another Botpress bot; the Free workspace quota is already 3/3 bots.

## Cloudflare invoice Workers

Both `shwe-mya-invoice` (production) and `shwe-mya-invoice-test` (test) are deployed with Browser Rendering and separate R2 buckets. Both contain PDF rendering and Messenger attachment sending code. The test Worker does not have the production Apps Script webhook URL binding. A trusted Orders T + Payments verification payload still needs to be connected and independently checked by the Worker.

## Official references

- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/
- https://docs.botpress.com/integrations/integration-guides/gsheets/
