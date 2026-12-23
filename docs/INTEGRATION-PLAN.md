# Integration plan and remaining blockers

## Current connected Development Bot state

- The existing **Shwe & Mya Development Assistant** is the test target. Do not create another bot; the Free workspace bot quota is 3/3.
- Google Sheets integration is installed and connected.
- The selected spreadsheet identity has been confirmed in Development Preview.
- Read-only Products, Delivery Rate, Orders-header and Payments-header checks have been executed. No Orders or Payments transaction rows were read and no Production Sheet writes were made.
- The user confirmed there is no separate Test Facebook Page; only the Production Page is connected. The sole authorized test recipient is Thae Ei Sung Acc; do not assume the earlier label “The Ei Aung Test Account” is the same identity. The user reports that Thae Ei Sung Acc's latest message says they want to buy, but this does not establish a Messenger PSID. Development Messenger remains configured-but-disabled and Production Messenger has no published agent. Do not publish/enable Production Bot for testing because it could affect all customer conversations.
- The deployed Meta webhook Worker currently forwards sender PSID + last-message timestamp to Apps Script and payment-proof image metadata; it does not forward inbound message text to Botpress. The customer-message relay to Botpress remains incomplete.
- Telegram handover Preview created one Desk ticket; the trace did not expose tool-call results, so Telegram notification delivery remains unverified. A read-only Telepath archive search for `handover` over 2026-12-18 to 2026-12-20 returned no matches in the saved/imported archive; that limited source does not prove delivery failed. Telepath reports setup incomplete; do not retry until the user checks iPhone Chat Automation.

## Verified Google Sheets schema and rules

### Products A:M
A SKU; B Product Name; C Description; D Category; E Variant; F Retail Price; G Wholesale Price (never show); H Promotion; I Stock; J Image URL; K Weight Kg; L Currency; M Expire Date.

- Exact SKU: column A exact match.
- Non-SKU search: complete Product Name B scan first; Category D scan only after a successful zero-match B scan.
- Retail price is shown automatically for a single identified item only when H is exactly `No` and F/L are valid.
- H = Yes or blank/invalid requires Admin confirmation; never quote a final price.
- M blank/invalid or expired blocks availability/checkout and requires staff confirmation.
- Stock must be a positive whole number. Invalid stock/currency requires staff handover.
- Wholesale Price G is staff-only.
- Product images may only be shared if customer-accessible; do not change Drive permissions.

### Delivery Rate A:F
A Route Code; B Origin; C Destination; D Fee per Kg; E Currency; F Active.

- Confirmed active route: Japan → Yangon, ¥800/kg.
- Billable weight rounds up (7.5 kg → 8 kg).
- No currency conversion.
- Free delivery only for non-sale ¥ goods subtotal ≥ ¥8,000; sale items retain delivery fee.
- Myanmar → Japan by-kilogram requests redirect to S & M Store.

### Orders A:T
A Order ID (blank until staff assigns); B Customer ID (blank); C Customer Name; D Telegram/User ID (blank); E Products; F Quantity; G Subtotal; H Delivery Fee; I Total; J Address; K Order Status; L Created At; M Notification Sent; N Notified At; O Phone Number; P Preferred Delivery Date; Q Preferred Delivery Time; R Messenger PSID; S Last Customer At; T Order Line Snapshot JSON.

### Payments A:Q
A Payment ID; B Order ID; C Amount; D Currency; E Payment Method; F Proof Reference; G Payment Status; H Verified By; I Verified At; J Notification Sent; K Notified At; L Proof Delivery Status; M Invoice Status; N Invoice File Key; O Invoice Sent At; P Meta Message ID; Q Invoice Error.

Only header rows were read for Orders and Payments. Payment records and customer transaction rows remain uninspected.

## Implemented source adapters

- `GoogleSheetsProductCatalogReader` and `GoogleSheetsDeliveryRateReader` read Products A:M and Delivery Rate A:F.
- `createBotpressGoogleSheetsReaders` binds the read-only `getValues` action through `actions.gsheets.getValues`.
- `GoogleSheetsOrderStore` maps Orders A:T, leaves staff-assigned IDs blank, checks request-key duplicates among rows with the same Messenger PSID, and performs one append attempt only. An uncertain append is never retried.
- The request key is embedded in the existing T snapshot JSON; no new Sheet column is added.
- `GoogleSheetsOrderSnapshotReader` reads the immutable T snapshot by staff-assigned Order ID.
- `GoogleSheetsPaymentReader` is read-only and fails closed unless a Paid row has Verified By and Verified At.
- `createBotpressGoogleSheetsTransactions` binds the verified `findRows` input shape and documented `appendValues` boundary. `findRows` was executed read-only and its input/output shape observed. `appendValues` has not been executed.
- `buildVerifiedInvoiceFromSheets` requires the Orders T snapshot and matching PaymentRecord before calling the invoice domain gate. It is not yet connected to Cloudflare.

## Invoice Worker status

- Production Worker: `shwe-mya-invoice`, R2 `shwe-mya-invoices`.
- Test Worker: `shwe-mya-invoice-test`, R2 `shwe-mya-invoices-test`.
- Both are deployed and contain Browser Rendering PDF generation, R2 storage and Messenger attachment sending code.
- The existing Worker invoice endpoint trusts caller-supplied item lines and payment verification fields. It does not independently validate Orders column T or the Payments sheet.
- The Test Worker settings show a separate test R2 bucket and a bound `APPS_SCRIPT_WEBHOOK_SECRET`, but the secret value is not readable through the current tools. The Test Worker has no `APPS_SCRIPT_EXEC_URL` binding. The protected `/test/pdf` route was not invoked and no test PDF/R2 object was created.
- Read-only inspection of the deployed Meta webhook code confirms it relays PSID + timestamp activity and payment-proof image metadata to Apps Script, but does not forward inbound message text to Botpress. No Worker code, binding, secret, R2 object or deployment was changed.

## Safe next sequence

1. Link the repository to the existing Development Bot via ADK Dev Console/CLI. This creates the generated local project/dependency metadata; do not create a new bot.
2. A non-deploying GitHub Actions validation workflow has now been added to this branch. Its first run and one rerun both failed with empty step lists; the log endpoint returned 404. No typecheck/build result is confirmed. Diagnose the runner failure before relying on CI. Do not use Codespaces.
3. Verify the generated `actions.gsheets` namespace and the actual `appendValues` result contract before enabling order persistence. Never test an append against Production.
4. Implement test-only order persistence with an approved isolated test spreadsheet if one is provided. Do not use Production Orders for fake test orders.
5. Keep Payment status changes staff-only. Do not test Telegram Test Payment or staff Confirm/Reject.
6. Connect the trusted invoice builder to Apps Script/Cloudflare. The Worker must validate a signed/authorized payload derived from Orders T and a staff-verified Payments row; never trust caller-supplied Paid fields or arbitrary line items.
7. The test Worker `/test/pdf` route is protected by the Worker API secret and writes a fixed test PDF to the test R2 bucket. Verify it only after the API key is safely available; do not use Production invoice data.
8. Inspect the matched Drive image's access without changing sharing permissions. Build a private image relay or approved Messenger attachment path; never make the folder public without client approval.
9. Verify Telegram staff notification through an observable result. The only permitted test payload remains exactly `{"event":"human_handover"}`, one attempt, no customer data, no retry.
10. There is no separate Test Page. Complete outbound reply/image E2E only through a direct, PSID-allowlisted path for Thae Ei Sung Acc on the Production Page; never enable/publish the Production Bot or message other conversations for this test. The PSID allowlist and safe send path are not implemented yet.

## Safety boundaries

- No Production Sheet writes, transaction-row reads, payment status changes, order creation, invoice sends, Drive permission changes or customer Messenger outbound messages.
- No Telegram Test Payment or staff Confirm/Reject tests.
- No Botpress publish/deploy, Cloudflare deployment or Codespaces. One GitHub Actions validation workflow was added to the existing PR branch; no deployment workflow was created.
- The existing production agent remains separate; draft safety rules were updated but not published.
- PR #2 remains Draft and unmerged.


## Follow-up implementation — trusted invoice and private image paths

### Trusted invoice verification (source staged, not deployed)

- `apps-script/Code.gs` now exposes authenticated `get_verified_invoice_data`. It requires an exact unique Order ID + Payment ID, Confirmed order, Paid payment, Verified By/At, valid Orders T snapshot, recomputed totals, and matching Orders G/H/I and Payments amount/currency.
- `apps-script/Invoice.gs` now calls the Worker using only Order ID + Payment ID. It does not send arbitrary invoice lines, prices, Paid claims, or verification fields.
- `workers/shwe-mya-invoice/worker.js` now calls Apps Script for trusted invoice data on both `/invoice` and `/send-invoice`. It binds R2 metadata to Payment ID + snapshot timestamp and uses the verified Orders PSID/Last Customer At for Messenger delivery.
- Worker and Apps Script changes are source-only in this branch. Deploy Apps Script first; only after the user confirms that deployment should the Production Worker be updated. Otherwise invoice generation fails closed.

### Private Drive image attachment path (source staged, not deployed)

- Apps Script `get_product_image_data` reads one exact SKU from Products A:M, follows only a Google Drive URL in column J, checks the file is a supported image and no larger than 4 MB, and returns bytes only to the authenticated Worker. It never changes Drive sharing.
- Apps Script caches inbound PSID activity for six hours (the CacheService TTL limit) and exposes an authenticated activity lookup.
- The Meta Worker inspects only inbound messages containing the exact purchase-intent phrase `ဈေးဝယ်ချင်လို့ပါ`; for those messages only, it requests the sender's Meta profile name and captures a PSID only if the profile name is exactly `Thae Ei Sung` or `Thae Ei Sung Acc`. It stores the PSID in Script Properties and refuses to overwrite a different existing PSID.
- Worker `/send-product-image` fetches the exact SKU image through Apps Script, checks the 24-hour messaging window, enforces the private Apps Script test-recipient PSID allowlist, uploads the image to Meta as a private Messenger attachment, and uses an R2 marker to block duplicate/uncertain sends.
- This route is not deployed and is not connected to a Botpress HTTP tool yet. It does not publish Drive URLs or make files public. The Worker does not yet relay inbound customer message text to Botpress.

### Source validation workflows

- `.github/workflows/validate-source.yml` is a credential-free workflow for syntax checks, synthetic invoice/image tests, adapter tests and TypeScript typecheck.
- `.github/workflows/validate-adk.yml` is a manual workflow for temporary Botpress login, ephemeral `adk link --local` to the existing bots, `adk check` and `adk build`. It requires the GitHub Actions secret `BOTPRESS_TOKEN`; it contains no deploy step.
- The credential-free `validate-source.yml` workflow was triggered 12 times during branch updates and every run failed before any step; jobs have no step records and log endpoints return 404, so no test assertion result is available. The workflow is now manual-only to avoid repeated runner failures. The manual `validate-adk.yml` workflow has not been run. This appears to be a GitHub Actions runner/permissions issue. The user should check repository Settings → Actions → General → Actions permissions, then manually start `Validate source and tests`; add a temporary Botpress token only for the ADK workflow.


## Apps Script deployment configuration — 2026-12-19

The Apps Script source package is still staged and has not been installed or deployed to the live Apps Script project.

### Required Script Properties

Set these in the existing Apps Script project's Script Properties without sharing their values in chat or source control:

- `APPS_SCRIPT_WEBHOOK_SECRET`: must match the Cloudflare Worker's `APPS_SCRIPT_WEBHOOK_SECRET`.
- `HANDOVER_WEBHOOK_SECRET`: the separate shared key used only by the fixed Botpress human-handover alert.
- `STAFF_BOT_TOKEN`: existing staff Telegram bot token.
- `CHAT_ID`: existing Shwe & Mya staff group chat ID.
- `INVOICE_WORKER_URL`: exactly `https://shwe-mya-invoice.tz94s44kjv.workers.dev`.

`TELEGRAM_WEBHOOK_SECRET` is generated automatically by `setTelegramWebhook()`; do not manually invent or copy it. The function now obtains the deployed Web App URL from `ScriptApp.getService().getUrl()`, so no deployment URL is hard-coded in source. Run `setTelegramWebhook()` once after deploying the Apps Script Web App version.

### Required Cloudflare Worker configuration

The Production Worker must have its existing secrets `APPS_SCRIPT_EXEC_URL` (the deployed Apps Script Web App URL) and `APPS_SCRIPT_WEBHOOK_SECRET` configured, plus the already-required Meta secrets and Browser/R2 bindings. Do not copy secret values into this repository or Notion.

### Source safety and tests

- `getVerifiedInvoiceData_()` now fails closed unless `Order Line Snapshot JSON` remains in Orders column T.
- The fixed-row `inspectTestOrder()` diagnostic was removed.
- `setTelegramWebhook()` no longer contains a hard-coded Apps Script deployment URL.
- Added offline test scripts for the Invoice.gs Worker transport and static Apps Script deployment safety. They are wired into `npm run test:adapters`.
- Code.gs, Invoice.gs and Worker source syntax compilation passed in the current review. Isolated mocked Apps Script tests passed for a valid trusted invoice, wrong-secret rejection, T-column enforcement, pending-payment rejection and amount-mismatch rejection; Invoice.gs Worker transport/configuration smoke tests also passed. The full Node dependency install, complete repository test suite, actual Apps Script runtime, Worker integration and production deployment remain unverified.

### Safe deployment order

1. Reconcile PR #2 with the current `main` branch and review the merge state.
2. Install both `Code.gs` and `Invoice.gs` together in the existing Apps Script project.
3. Set the required Script Properties, deploy a new Web App version, then run `setTelegramWebhook()` once.
4. Verify the Apps Script Web App URL and authenticated Worker callback before any Production Worker update.
5. Deploy the Worker only after explicit production approval; keep Botpress unpublished until the owner approves live Page impact.


## Backend completion staging — 2026-12-19

### Apps Script final package

- `Code.gs` and `Invoice.gs` are kept together in this PR branch. `Code.gs` includes the trusted Orders T + staff-verified Payments invoice endpoint, private Drive image retrieval, Telegram callback verification, and Meta activity/proof handlers.
- Added `inspectBackendConfiguration()`: logs only configuration-presence flags and does not print secret values.
- Added `testStaffTelegramNotification()`: sends one fixed staff-only message with no customer/order/payment data. It is one-shot; a previous `SENDING` or `UNKNOWN` state blocks automatic retries. Run it manually only after Apps Script is deployed and Script Properties are set.
- `setTelegramWebhook()` must be run once after deploying the updated Apps Script Web App. Edit the existing deployment to a new version so the existing URL remains stable; do not create a different deployment URL unless the Cloudflare `APPS_SCRIPT_EXEC_URL` binding is also updated.
- Required Script Properties: `APPS_SCRIPT_WEBHOOK_SECRET`, `HANDOVER_WEBHOOK_SECRET`, `STAFF_BOT_TOKEN`, `CHAT_ID`, and `INVOICE_WORKER_URL` set to the approved Production Worker URL. Secret values are not recorded in this repository.

### Cloudflare Production Worker staging

- Existing Production deployment remains Version 8 at 100% traffic.
- Uploaded Version 9 during staging, then superseded it with Version 10. Version 10 ID: `f7df99b3-fc5c-4163-87da-b1975f4ae6ce`.
- Read-back verified Version 10 source exactly matches this branch's `workers/shwe-mya-invoice/worker.js` (38,359 bytes). Version 10 carries forward existing `secret_text`, `plain_text`, Browser and R2 bindings and adds a dedicated `BOTPRESS_IMAGE_API_KEY` secret binding. No existing secret values are written into Git or this document.
- Version 10 is uploaded but NOT deployed. The latest deployment remains Version 8 at 100%. Do not deploy until the user has installed and deployed the final Apps Script source and the Apps Script callback is verified.

### Private Drive image tool

- Worker endpoint `POST /send-product-image` uses a dedicated `BOTPRESS_IMAGE_API_KEY`, not the Apps Script webhook secret.
- The endpoint accepts only an exact SKU. It obtains the approved test PSID from Apps Script itself; it no longer accepts a recipient ID from Botpress/model input. It also checks recent customer activity, the Messenger response window, private Drive image MIME/size and a one-shot R2 delivery marker.
- Added Production Draft HTTP tool `Send Product Image — Test Recipient Only` with required SKU input. It is draft-only and has not been executed.
- Botpress MCP refuses credentials in HTTP tool headers/query parameters; the tool currently has `authType: none`. Configure API-key authentication in the Botpress Tools editor using the dedicated Worker key before executing it. Do not make the endpoint public or put the key in the request body.
- The approved test account must send the exact opt-in phrase again after the Apps Script and Worker are deployed so the new webhook captures the test PSID and recent Messenger activity. Do not send an image before that capture.

### Messenger native inbound channel and publication boundary

- The Cloudflare Worker Meta webhook forwards sender PSID/timestamp activity and payment-proof image metadata to Apps Script. It does not forward general customer message text.
- Botpress channel readback reports Messenger `delivery_enabled_no_published_agent`. Live Botpress conversation history contains inbound user messages dated 2026-12-15 whose channel is recorded as `unknown`, followed by a temporary-unavailable agent response. This indicates a native inbound path may already deliver to Botpress, but the available connector cannot prove those messages came through Messenger specifically.
- Do not create a second Worker-to-Botpress relay unless a later live trace proves the native route is not working. The connected Botpress integration catalog does not expose a supported Webhook/Messenger integration for this purpose; do not guess any endpoint or credential.
- The missing published agent definition explains why Botpress did not respond. Publishing would activate the agent for all Page conversations, not only the approved test account. Keep production publish approval-gated until the owner explicitly authorizes production-wide activation or an isolated test Page/recipient gate is available.

### Live operation boundaries

- No Production Worker deployment, Apps Script deployment, Botpress publish, Orders append, Payment row read, or Messenger send was performed in this staging pass.
- No supported real test order has been supplied: the prior Bunny example uses Yangon → Japan, which is explicitly unsupported for by-kg delivery. Do not append it to Production Orders.
- No staff-verified test payment exists. Do not read unrelated customer payment rows or invent a Paid row.
- Telegram Staff Notification group arrival cannot be independently verified from the connected Telegram archive: exact group search returned no saved/imported match. After Apps Script deployment, run the one-shot `testStaffTelegramNotification()` function and check the Shwe & Mya Staff Notification group manually.
- Offline source syntax and mocked invoice/image safety checks do not substitute for Apps Script runtime or end-to-end live verification.

## Production integration update — 2026-12-19

- Production Worker `shwe-mya-invoice` Version 16 (`624916f4-b254-452c-90bd-a50c9014eec2`) is deployed at 100% traffic. The existing Apps Script URL, all secret bindings by name, Browser Rendering v2 and invoice R2 bucket were read back and retained.
- Version 16 aligns the Worker/Apps Script contracts: `/invoice` returns the `orderId` and `invoiceNumber` fields that Invoice.gs checks; Meta payment-proof relay sends `imageUrl`, which Code.gs reads.
- The `invoices/` R2 prefix currently has no objects. No real PDF or Messenger invoice delivery has been verified.
- The Apps Script production deployment and Script Properties remain user-reported and cannot be independently read back through the available connection.
- Botpress has no published agent definition. No supported native Messenger/Webhook relay URL or Runtime credential is exposed by the current Botpress connection; do not invent one. Keep the agent unpublished until the correct native Messenger route is securely verified and the production test boundary is safe.
- No real Paid order callback was executed. Use a genuine staff-confirmed Paid order and explicit order-specific authorization for invoice E2E; never use synthetic data or the protected `/test/pdf` endpoint.
- PR #2 remains Draft/unmerged while full adapter tests, typecheck and ADK build are outstanding.