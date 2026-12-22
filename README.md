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

- ADK CLI is pinned independently at @botpress/adk-cli@2.0.6; runtime is pinned at @botpress/runtime@2.0.7. These are the latest stable 2.0 package releases identified during this migration; the 3.0 line is still beta and is intentionally excluded.
- Node.js baseline is 22 or newer. TypeScript is pinned at 5.9.3.
- Production Bot Draft revision 1797960375183 has been captured into botpress-snapshot/playbooks/ (13 complete workflow JSON definitions), playbook-index.json, and a sanitized agent-tools.json inventory (113 tool entries; no secret values).
- src/conversations/workflowCatalog.ts loads all 13 captured workflow specifications into the ADK customer conversation. The customer conversation now exposes verified product lookup, per-kg delivery quote, idempotent order submission, read-only order diagnostic/status, domestic packing continuation, private image-send, and fixed human-handover tools. Trusted Messenger identity values are captured in closures, not model-supplied tool arguments.
- agent.config.ts declares per-environment service configuration and optional secrets. No secret values, Botpress account tokens, or integration credentials are committed.
- Global Production instructions, all 6 structured FAQs, channel intent, escalation settings, knowledge inventory, MCP server inventory and draft readiness metadata have also been captured. The current Draft has Messenger and Telegram enabled but delivery is unverified; native Desk escalation is disabled; the Knowledge base has 0 files.
- This is an in-progress source conversion, not yet a complete validated ADK backup. Remaining work includes the full order/checkout, domestic packing/quote, payment-proof, order-status, refund and tracking tool bindings; integration dependency snapshot; package lockfile; full ADK check/build/export/import validation; and regression coverage.
- Production Bot, Production Sheet, Cloudflare deployment, Apps Script deployment, Messenger/Telegram connections, and publishing have not been changed by this reconstruction branch.
