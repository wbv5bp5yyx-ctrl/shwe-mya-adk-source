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
- Category fallback after a completed zero-match Product Name search returned 8 candidates for `ငါးခြောက်`. The corrected Development Preview response was re-tested and displayed a readable Burmese numbered list, with an explicit staff-confirmation caveat because expiry data was blank.
- The test product row had blank Promotion H, Weight K and Expire Date M. The playbook now blocks unverified price/expiry availability claims and routes the production customer workflow to staff.
- Delivery Rate contains an active Japan-to-Yangon route at ¥800/kg. The delivery domain no longer treats this confirmed route as a demo-only rate.
- Orders A:T header mapping and Payments A:Q header mapping were read. No Orders or Payments transaction rows were read.

## Important remaining gaps

- The repository is not persistently linked to the existing Development Bot through a local ADK CLI environment. A manual GitHub Actions workflow now performs an ephemeral `adk link --local` to the existing Production + Development Bot IDs and runs `adk check` / `adk build`; it requires a temporary `BOTPRESS_TOKEN` Actions secret and has not yet been run.
- The Orders append action has not been executed. No Production Sheet cell has been written.
- Payment rows have not been read; no payment status has been changed. Staff Confirm/Reject and Telegram Test Payment remain explicitly untested.
- Trusted invoice verification is now staged in `apps-script/Code.gs`, `apps-script/Invoice.gs`, and `workers/shwe-mya-invoice/worker.js`. The Apps Script endpoint re-reads Orders T + the matching staff-verified Paid Payments row; the Worker accepts only Order ID + Payment ID and validates the returned snapshot. This code is not deployed yet. Keep the current Production Worker invoice route disabled for real invoices until Apps Script and Worker updates are deployed in sequence.
- Test Worker `/test/pdf` and R2 E2E remain untested. The route requires the Worker API secret (`X-API-Key` or Bearer); the secret value is not exposed to this runtime. The test Worker has a separate test R2 bucket and no Production Apps Script URL binding.
- An offline synthetic Worker invoice E2E harness (`scripts/test-worker-invoice-e2e.js`) now covers the trusted verification handoff, PDF/R2 metadata, idempotent generation/send, PSID and 24-hour-window guards, and uncertain-send retry blocking. It is wired into `scripts/test-adapters.sh`, but has not yet run in GitHub Actions or against the deployed Test Worker/Meta APIs.
- Private Drive product image retrieval and Messenger attachment delivery are now staged in Apps Script + Worker source. Apps Script reads only the exact Products SKU's private Drive file, returns image bytes to the authenticated Worker, and never changes Drive permissions. The Worker route is restricted to the test PSID captured in Apps Script and enforces the Messenger 24-hour window. The route is not deployed or connected to a Botpress tool yet.
- The user confirmed there is no separate Test Facebook Page; only the Production Page is connected in Botpress. The sole authorized test recipient is **Thae Ei Sung Acc**; do not assume the earlier label “The Ei Aung Test Account” refers to the same person. The user reports that Thae Ei Sung Acc's latest message says they want to buy, but this does not establish a Messenger PSID. Development Messenger remains configured-but-disabled and Production Messenger has no published agent. Do not publish/enable the Production Bot for isolated testing because it could affect all customer conversations. No outbound Messenger message was sent.
- The current deployed Meta webhook Worker relays PSID + last-message timestamp and payment-proof image metadata; it does not relay customer message text to Botpress. The new source adds an exact-message + exact-profile-name test-recipient PSID capture, but it is not deployed. Inbound text routing to Botpress remains an integration gap.
- One harmless Production Draft Preview handover test opened a Desk ticket. Conversation trace did not expose tool-call results, so Telegram notification delivery could not be confirmed. No retry was made.
- Full-repository typecheck, ADK build and ADK runtime tests remain unverified. Two GitHub Actions workflows are staged: `validate-source.yml` runs syntax checks, synthetic invoice/image tests, adapter tests and typecheck without credentials; `validate-adk.yml` performs ephemeral ADK link/check/build with a temporary `BOTPRESS_TOKEN`. The source workflow was triggered 12 times during branch updates and every run failed before any step; jobs have no step records and log endpoints return 404, so no test assertion result is available. The workflow is now manual-only to avoid repeated runner failures. The manual ADK workflow has not been run. The repository still has no lockfile and dependencies remain `latest`.

## Safety and cost controls

- No Production Sheet writes, payment changes, customer orders, invoices, Messenger outbound messages, or Drive permission changes. Apps Script and Worker changes remain source-only in the Draft PR.
- No Telegram Test Payment or staff Confirm/Reject test.
- No Botpress publish/deploy, Cloudflare deployment, or Codespaces. GitHub Actions workflows were added to the Draft PR branch; the source-validation workflow has not yet returned a run.
- The existing production agent remains unpublished/unmodified by deployment. Product Inquiry draft safety rules were updated only in Draft.
- Do not create another Botpress bot; the Free workspace quota is already 3/3 bots.

## Cloudflare invoice Workers

Both `shwe-mya-invoice` (production) and `shwe-mya-invoice-test` (test) are deployed with Browser Rendering and separate R2 buckets. The repository now contains the retrieved Production Worker source plus staged trusted invoice and private image attachment changes. No Worker deployment has been made. The Test Worker still has no Production Apps Script URL binding.

## Official references

- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/
- https://docs.botpress.com/integrations/integration-guides/gsheets/

## Latest production verification — 2026-12-19

- Cloudflare Worker Version 16 is deployed to Production at 100% traffic. It was built from the PR #2 branch source and retains the Apps Script, secret, Browser Rendering and invoice R2 bindings.
- Version 16 fixes the Invoice.gs response contract (`orderId` and `invoiceNumber`) and the Meta payment-proof `imageUrl` payload contract.
- Production R2 `invoices/` currently has no PDF objects. No live invoice PDF, R2 storage or Messenger delivery E2E has been verified.
- Apps Script deployment is user-reported but its active version and Script Properties remain independently unreadable. Botpress Draft is ready but no published agent definition exists; live customer messaging remains unpublished.
- PR #2 remains Draft and unmerged. Syntax and static checks passed; the full adapter tests, typecheck and ADK build remain unverified.

## ADK 2.0 reconstruction (2026-12-23)

- Independent exact pins: `@botpress/adk-cli@2.0.6`, `@botpress/runtime@2.0.7`, TypeScript `5.9.3`; Node.js baseline 22+ (`.nvmrc` = 22, `.npmrc` enforces exact saves).
- Captured Production Draft revision `1797960375183`: all 13 complete playbook JSON definitions, sanitized 113-entry tool inventory, global agent instructions/guardrails, 6 FAQs, identity, escalation, channel and MCP inventories, Knowledge status and publish-readiness metadata.
- The older `botpress-snapshot/agent-config.json` is explicitly marked as a legacy capture from revision `1797527307500`; do not treat it as current.
- The ADK conversation uses a compact workflow trigger index and loads the full relevant playbook on demand. It also loads the captured global instructions and FAQs.
- Nine ADK tools are defined: full playbook loader, product lookup, delivery quote, idempotent order submission, read-only order diagnostic, read-only order/payment status, domestic packing continuation, private product image delivery, and fixed human handover.
- Product lookup preserves Product Name B first, Category D only after no name match, exact SKU matching, 40-row chunk scanning, two consecutive empty-chunk completion, B:E-only ambiguity candidates and exact row reread after variant selection. Expiry dates are validated and normalized; blank expiry is non-blocking. Product inquiry can send a safe image while price/expiry requires staff confirmation. Wholesale price, weight, SKU and row numbers remain internal.
- Order submission checks the exact Production Orders A:T headers, uses immutable snapshot v1/v2, a confirmation-message-scoped idempotency key, one append attempt and Apps Script-owned Order ID generation. Japan domestic packing and the Worker `/send-order-total` → Apps Script trusted quote contract are reconciled at source level.
- Identity-sensitive tools receive Messenger PSIDs and conversation/message IDs through trusted runtime closures. Recipient-bound actions require the message sender and user Messenger tags to agree; the Worker independently verifies recent Page activity and messaging-window eligibility.
- Production Draft channel inventory shows Messenger and Telegram enabled but delivery unverified; Webchat Classic is enabled but unmanaged in the Draft. Native Desk escalation is disabled. The captured Knowledge base has zero files; six structured FAQs are captured. Google Drive MCP authentication is expired and is not enabled by default.
- `agent.config.ts` contains service configuration and optional secret declarations only. Secret values are not committed. The Apps Script Web App URL is hidden by Botpress tool inspection and must be supplied in the destination account.
- The current Production model/defaultModels selection was not exposed by available read-only metadata calls and is intentionally not guessed. No `agent.json` Production link was added.
- A manual source-only workflow `.github/workflows/validate-adk-source.yml` is prepared to generate/commit the lockfile, run adapter tests and typecheck, then run `adk check`, `adk build` and `adk export --no-config`. It has not been run. No lockfile, ADK archive, clean-account import or end-to-end validation exists yet.
- ADK export/import does not migrate Botpress Cloud integrations, channel connections, Tables rows, Knowledge data or Conversations. These require separate destination-account setup and a controlled cutover.
- Production Bot, Production Sheet, Cloudflare deployment, Apps Script deployment, Messenger/Telegram connections, external messages and publishing were not changed by this reconstruction branch.
