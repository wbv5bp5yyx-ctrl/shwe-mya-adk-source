# Integration plan and remaining blockers

## Current connected Development Bot state

- The existing **Shwe & Mya Development Assistant** is the test target. Do not create another bot; the Free workspace bot quota is 3/3.
- Google Sheets integration is installed and connected.
- The selected spreadsheet identity has been confirmed in Development Preview.
- Read-only Products, Delivery Rate, Orders-header and Payments-header checks have been executed. No Orders or Payments transaction rows were read and no Production Sheet writes were made.
- Messenger inbound test messages appear in Botpress conversation history, but the bot has not replied. The Development Messenger channel remains configured-but-disabled; the production channel has no published agent. Do not assume inbound record equals outbound delivery.
- Telegram handover Preview created one Desk ticket; the trace did not expose tool-call results, so Telegram notification delivery remains unverified. Do not retry an uncertain notification.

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
- No Worker route was invoked and no Worker code, binding, secret, R2 object or deployment was changed in this continuation.

## Safe next sequence

1. Link the repository to the existing Development Bot via ADK Dev Console/CLI. This creates the generated local project/dependency metadata; do not create a new bot.
2. Run `npm run test:adapters` in an approved Node.js 22+ environment. Then run full repository typecheck and the official ADK validation/build workflow. No GitHub Actions or Codespaces unless explicitly approved.
3. Verify the generated `actions.gsheets` namespace and the actual `appendValues` result contract before enabling order persistence. Never test an append against Production.
4. Implement test-only order persistence with an approved isolated test spreadsheet if one is provided. Do not use Production Orders for fake test orders.
5. Keep Payment status changes staff-only. Do not test Telegram Test Payment or staff Confirm/Reject.
6. Connect the trusted invoice builder to Apps Script/Cloudflare. The Worker must validate a signed/authorized payload derived from Orders T and a staff-verified Payments row; never trust caller-supplied Paid fields or arbitrary line items.
7. Deploy changes only to the test Worker after explicit approval; verify PDF and test R2 storage, then use the authorized Test Page/account to test attachment delivery within the Messenger 24-hour window.
8. Inspect the matched Drive image's access without changing sharing permissions. Build a private image relay or approved Messenger attachment path; never make the folder public without client approval.
9. Verify Telegram staff notification through an observable result. The only permitted test payload remains exactly `{"event":"human_handover"}`, one attempt, no customer data, no retry.
10. Complete Messenger outbound reply/image E2E only after confirming the exact Test Page is connected to the Development Bot. Do not publish to the Production Page.

## Safety boundaries

- No Production Sheet writes, transaction-row reads, payment status changes, order creation, invoice sends, Drive permission changes or customer Messenger outbound messages.
- No Telegram Test Payment or staff Confirm/Reject tests.
- No Botpress publish/deploy, Cloudflare deployment, GitHub Actions or Codespaces.
- The existing production agent remains separate; draft safety rules were updated but not published.
- PR #2 remains Draft and unmerged.
