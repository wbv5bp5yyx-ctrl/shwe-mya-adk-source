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
