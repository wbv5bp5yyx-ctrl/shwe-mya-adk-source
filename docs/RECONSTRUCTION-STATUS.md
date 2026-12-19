# Reconstruction status

## Development Bot and Production Sheet verification (2026-12-19)

- Development Bot: **Shwe & Mya Development Assistant**.
- Google Sheets integration is installed and connected.
- The selected spreadsheet identity was confirmed as the approved Product Catalog spreadsheet.
- Read-only Development Preview tests succeeded:
  - Product Name partial lookup returned a match for the test keyword.
  - Exact SKU `SM-064` lookup returned exactly one match at row 66.
  - Category fallback ran only after a complete zero-match Product Name scan and returned category candidates for the test keyword.
  - Delivery Rate A:F read returned the active Japan-to-Yangon route at ¥800/kg.
  - Orders A:T and Payments A:Q header rows were read for schema mapping only.
- No Orders or Payments transaction rows were read. No Production Sheet writes were performed.
- The exact `findRows` input contract was observed in a read-only test: `spreadsheetId`, `sheetName`, `searchColumn`, `searchValue`; output includes `rows[].rowIndex`, `rows[].values`, and `totalMatches`.
- The Product row mapper was corrected to accept a returned A:L row when trailing Expire Date M is blank and omitted by Sheets.
- One earlier Category fallback Preview response exposed raw JSON. After the playbook correction, the `ငါးခြောက်` category query was re-tested: it returned 8 candidates in readable Burmese numbered text and explicitly warned that expiry data was blank and required staff confirmation.

## Added to GitHub

- Initial ADK v2 scaffold and non-secret Botpress snapshot.
- Catalog A:M mapping, Product Name-first / Category-fallback search, exact-SKU orchestration, customer-safe projection and strict validation.
- Delivery Rate A:F mapping and quote orchestration.
- Read-only Google Sheets adapters and direct `actions.gsheets.getValues` binding.
- Orders A:T append adapter:
  - A Order ID blank for staff assignment.
  - B Customer ID blank.
  - D Telegram/User ID blank.
  - K status `Pending`.
  - R Messenger PSID, S Last Customer At, T immutable snapshot JSON.
  - A request key is embedded in the T snapshot JSON and checked against existing rows for the same Messenger PSID before append.
  - One append attempt only; no automatic retry after an uncertain result.
- Orders T snapshot reader and read-only Payments A:L lookup adapter.
- Direct `actions.gsheets.findRows` and `actions.gsheets.appendValues` binding. The findRows schema is verified; appendValues has not been executed.
- Payment Store and invoice-data ports, plus `buildVerifiedInvoiceFromSheets` to gate invoice content on an immutable Orders T snapshot and matching staff-verified Paid payment record.
- Offline adapter test configuration and `npm run test:adapters` runner.

## Delivery rules verified

- Active route: Japan → Yangon, ¥800/kg.
- 7.5 kg rounds up to 8 kg, giving ¥6,400 delivery fee.
- Free delivery remains limited to non-sale ¥ goods subtotal ≥ ¥8,000.
- Sale items retain the delivery fee.
- Myanmar → Japan by-kilogram delivery remains redirected to S & M Store.
- The former demo-rate confirmation gate was removed because the route is confirmed in the connected Production Delivery Rate tab.

## Product safety findings

- The test Product row had a valid SKU, Product Name, retail price and stock, but blank Promotion H, Weight K and Expire Date M.
- No final price may be quoted when H is blank/invalid.
- No availability or unexpired claim may be made when M is blank/invalid; production Product Inquiry now routes that case to staff.
- Invalid stock and currency also require staff confirmation and handover.
- Wholesale Price G remains staff-only.
- The development Preview playbook now automatically shows retail price only for a single product with H exactly `No` and valid F/L, and blocks availability claims when M is blank/invalid.

## Messenger and Telegram checks

- Two inbound messages were observed in Development Bot conversation history on 2026-12-19, but neither trace contained a display name or Messenger PSID, so they cannot be attributed to the authorized test recipient. The user clarified that no separate Test Facebook Page exists; only the Production Page is connected. The user reports that Thae Ei Sung Acc's latest Page message says they want to buy; this statement does not itself identify a Botpress conversation or PSID.
- Development Messenger remains configured-but-disabled; Production Messenger reports delivery enabled but no published agent. The sole authorized test recipient is Thae Ei Sung Acc; do not assume the earlier label “The Ei Aung Test Account” is the same identity. Do not publish/enable the Production Bot for testing because that could affect other customer conversations. Outbound Messenger E2E is not passed.
- The deployed Meta webhook Worker relays PSID + timestamp activity to Apps Script and payment-proof image metadata; it does not forward inbound message text to Botpress. The customer-message relay to Botpress remains incomplete.
- One harmless Production Draft Preview request for a human opened a Desk ticket. The trace recorded `ticket_opened`, but tool-call coverage was unavailable; Telegram notification delivery is not confirmed. No retry was made.
- No outbound Messenger message, Telegram Test Payment, or staff Confirm/Reject test was performed.

## Invoice Workers

- Both production `shwe-mya-invoice` and test `shwe-mya-invoice-test` Workers are deployed with Browser Rendering and separate R2 buckets.
- Both contain PDF rendering, R2 storage and Messenger attachment sending code.
- The current invoice endpoint still trusts caller-supplied payment verification fields and item lines; it does not independently verify Orders T and Payments rows.
- The ADK invoice gate is source-only and is not connected to the Worker. No Worker route or R2 object was changed.

## Test results

- Isolated TypeScript harness passed for:
  - Product Name partial, Category partial and exact SKU filtering.
  - Delivery Rate A:F mapping and explicit ROWS dimension.
  - Product row with trailing blank M.
  - Japan → Yangon ¥800/kg, 7.5 → 8 kg rounding, non-sale free delivery, sale fee retention and Myanmar → Japan redirect.
  - Orders A:T mapping, request-key duplicate detection and one-shot uncertain append handling.
  - Payments A:L mapping and fail-closed staff-verified Paid requirement.
  - Orders T snapshot lookup and invoice gate.
- The committed `test:adapters` script has not yet been run against the full repository/dependency installation.
- Full-repository typecheck, ADK build, ADK runtime test and end-to-end invoice/Messenger tests remain unverified. A GitHub Actions validation workflow was added to the existing PR branch; its first run failed with no step records and unavailable logs, so it provides no validation result yet.

## Remaining blockers

1. Link the existing repository to the Development Bot via ADK Dev Console/CLI; do not create another bot.
2. Run the committed adapter test script and full typecheck in an approved environment.
3. Verify `appendValues` output schema without writing to Production, then perform order persistence only after a real customer-confirmed order.
4. Do not read Payments rows or test payment decisions until separately authorized; keep staff verification in the trusted staff workflow.
5. Connect the immutable snapshot + staff-verified payment invoice gate to the test Worker, then test PDF/R2 in the test environment.
6. Verify Drive image access without changing permissions; implement a private image relay/Messenger attachment path.
7. No separate Test Page exists. Build a direct Messenger test-send path restricted to The Ei Aung Test Account's PSID on the Production Page; do not publish/enable the Production Bot. This allowlist path is not implemented yet.
8. Verify Telegram staff notification from an observable tool result; do not retry an uncertain notification.

## Safety and cost controls

- No Production Sheet writes, order/payment changes, customer invoices, Drive permission changes or outbound Messenger messages.
- No Telegram Test Payment or staff Confirm/Reject test.
- No Botpress publish/deploy, Cloudflare deployment or Codespaces. One GitHub Actions validation workflow was added to the existing PR branch; no deployment workflow was created.
- PR #2 remains Draft and unmerged.


## Image API-key diagnosis — 2026-12-19 (supersedes earlier image-key status)

- The existing Botpress HTTP tool `send_product_image_test_recipient_only` is configured with `authType: apiKey`; readiness is `ready: true`, and the readiness check did not execute the tool.
- Its saved description specifies API-key authentication through the `X-Api-Key` query parameter. Cloudflare request telemetry for the single approved SM-003 attempt shows a POST to `/send-product-image` returning HTTP 401 from active Worker Version 11. The request contained no `X-API-Key` header. Query strings are redacted in Worker observability, so the query parameter name and value cannot be inspected without weakening secret redaction.
- Cloudflare settings confirm a `BOTPRESS_IMAGE_API_KEY` `secret_text` binding exists; the secret value is write-only and is not returned by the API. Do not infer a missing secret from the redacted readback.
- The prior 401 therefore does not prove that the two key values differ. Remaining possibilities include query-parameter name/casing normalization, whitespace around the configured value, or a runtime secret binding issue. No secret value was logged or retrieved.
- Staged a source-only fix on this Draft PR branch: accept API-key query names case-insensitively for `X-Api-Key` / `apiKey` variants, trim surrounding whitespace, compare using the existing constant-time helper, and expose only a boolean `imageAuthConfigured` field on the existing health response. Added six focused helper cases to `scripts/test-worker-image-safety.js`.
- Isolated source syntax compilation and six helper behavior checks passed. The repository test script and full test suite have not been run. No GitHub Actions were run.
- The source change is not deployed. No Botpress tool execution, Messenger send, Production publish, Cloudflare deployment, Sheets write, or Telegram message occurred after the single approved 401 attempt. Do not retry the image send without new explicit approval.


## Image API-key correction deployed — 2026-12-19

- Uploaded Worker Version 13 from the existing Draft PR branch source and deployed it to production at 100% traffic.
- Version ID: `6ebcf065-fbbb-48ea-b7ae-0ff9112c1de8`; deployment ID: `7edd7ed8-3fca-4e36-aee6-d0a7722bf25d`.
- The deployment response confirmed the required existing bindings were retained, including all five `secret_text` bindings by name (values remain redacted), Browser Rendering v2, the existing R2 invoice bucket, Apps Script URL, and Meta App ID.
- Cloudflare deployment and architecture readback both confirm Version 13 at 100%. No Worker secret values were read or logged.
- Public `/health` endpoint could not be fetched from the available web/container runtime, so the new `imageAuthConfigured` boolean has not yet been observed from a live HTTP response.
- No Botpress image tool invocation or Messenger send was performed after deployment. The previous single approved SM-003 attempt remains the only image-send test; it returned 401. No retry occurred.
- The deployed change now accepts case-insensitive API-key query parameter names, trims surrounding whitespace and uses constant-time comparison. GitHub PR #2 remains Draft and unmerged; the deployed code is from its branch.


## Botpress and Worker verification follow-up — 2026-12-19

- Cloudflare API readback confirms Worker Version 13 is deployed at 100%, Workers Logs and Traces are enabled, and the existing `BOTPRESS_IMAGE_API_KEY` secret binding is present (value remains write-only).
- Cloudflare telemetry query confirms a previous `GET /health` returned HTTP 200 on Worker Version 8. No `/health` invocation is present for Version 13 yet, so the new `imageAuthConfigured` response field has not been observed live. Public HTTP access from the current runtime was unavailable.
- Botpress Production Draft readback: existing image tool `send_product_image_test_recipient_only` has `authType: apiKey`, but the returned metadata lists both `queryNames: []` and `headerNames: []`. Its description says the key should be sent as query parameter `X-Api-Key`. The existing Human Handover Notification tool returns `queryNames: ["X-Api-Key"]`, showing the configuration difference. Current Botpress MCP exposes no operation to change the API-key auth location; `update_http_tool` only updates URL, headers, query parameters, body, inputs and timeout. Do not insert the secret as a literal query parameter or create a duplicate tool. This is an unresolved configuration blocker for the image call.
- Botpress channel readback: Messenger is enabled in Draft but Production reports `delivery_enabled_no_published_agent`; no published definition exists. Publish readiness reports no blockers and canPublish=true, but no publish was performed.
- The Meta webhook Worker still relays activity and payment-proof metadata to Apps Script, not incoming Messenger text to Botpress. Customer-message relay remains incomplete.
- No new image-tool invocation, Messenger send, Preview chat, production publish, Sheets write, Telegram notification, or GitHub Actions run was performed during this audit.


## Relay prerequisites and readiness recheck — 2026-12-19

- Cloudflare Worker settings expose only these secret bindings: `APPS_SCRIPT_WEBHOOK_SECRET`, `BOTPRESS_IMAGE_API_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, and `PAGE_ACCESS_TOKEN`. There is no `BOTPRESS_BOT_ACCESS_KEY` binding. Secret values were not read.
- Botpress Runtime API incoming-message creation requires a valid Bot or Integration token, `x-bot-id`, the exact installed integration identity, a defined channel name, and valid user/conversation tags. The available Botpress MCP has no action to read the Messenger integration webhook/configuration identity or create a Bot Access Key. Do not invent the ID, channel schema, webhook URL, or token.
- Botpress readiness recheck: image tool and handover tool both report `ready: true`, `executed: false`; this is configuration readiness only, not a live request test. Draft publish readiness reports `canPublish: true`, no blockers, revision `1797669471983`; no publish performed.
- Official Botpress docs confirm Runtime API uses Bot/Integration authentication and incoming messages are created through the installed Integration's Runtime API; official Messenger integration requires a published bot and a configured webhook. See the official documentation links in the chat record.
- Implementation remains blocked on secure Botpress credentials and exact Messenger integration metadata. Do not store a broad PAT in Cloudflare or publish without separate explicit approval.


## Product image delivery audit — 2026-12-19

- Production Worker readback confirms Version 13 (version `6ebcf065-fbbb-48ea-b7ae-0ff9112c1de8`) is serving 100% of traffic. Existing `BOTPRESS_IMAGE_API_KEY` and Apps Script secret bindings remain present by name; secret values are write-only and were not read.
- Cloudflare observability shows the only retained `POST /send-product-image` attempt was at 2026-12-19 08:37:01 UTC and returned HTTP 401 on Version 11 (`413e7696-cd08-4c6a-9610-6dd4a0f0cae0`). No `/send-product-image` or `/health` request is recorded for Version 13 after deployment. Query-string redaction is enabled; do not infer the submitted API-key value or placement from logs.
- Worker source includes a private Google Drive image retrieval path: it calls Apps Script `get_product_image_data` for an exact SKU, validates the returned image bytes/MIME/size, then uploads the image attachment to Meta and sends it. The route deliberately resolves only the single approved test PSID from Apps Script; it does not accept a customer PSID from the bot. It is therefore test-recipient-only, not a customer-facing production image tool.
- Apps Script source in this Draft PR includes `getProductImageData_`: reads Products A:M, validates SKU uniqueness and the Image URL in J, extracts a Drive file ID, uses the Apps Script Drive identity to read a private file without changing its sharing permissions, and returns validated image bytes. Its test file contains 12 assertions, but no live Production Apps Script deployment or end-to-end retrieval has been confirmed.
- Botpress Product Inquiry Playbook currently instructs the agent to provide only a clickable image link when intentionally customer-accessible and explicitly says not to claim inline Messenger image delivery. It does not call the restricted image tool. This is currently the safe behavior and was not changed.
- Google Sheets `getRow`, `findRows`, and `getValues` integration metadata reports `liveStatus: connected` but `requiresSetup: true`; no Production Sheet read was executed in this audit. The Product Inquiry playbook references `getValues` for the production Products A:M lookup, but runtime access remains unverified.
- Botpress Messenger is enabled in Draft but live status is `delivery_enabled_no_published_agent`; no published agent exists. Do not publish without separate approval.
- The Botpress image HTTP tool remains `authType: apiKey` and restricted to the test recipient. Its readiness check is configuration-only (`executed: false`). The connected MCP cannot safely edit its encrypted API-key authentication placement/value, and no retry was made after the prior 401.
- No Messenger image was sent, no customer was contacted, no Drive permission changed, no Sheet was written, no Botpress publish occurred, and no GitHub Actions workflow was run.
- Current blockers for customer-facing inline images: confirm the Apps Script deployment contains `get_product_image_data`; verify Production Sheets read access; implement a customer-scoped recipient path using a verified Messenger PSID/integration identity (not the fixed test PSID); configure the HTTP tool's secret authentication through a supported secure API; then run one separately approved test to the approved test recipient before enabling customer use.


## Customer-facing Google Drive product image path — 2026-12-19

- User supplied a sample Google Drive preview URL with file ID `1WR7iQCdnTTZYvj6iFnPyF2Eybhrmqz1c`. The URL format is supported by the existing Apps Script helper's `/file/d/{id}` parser; the raw preview URL is not sent to customers.
- Existing Apps Script source in this Draft PR already contains `getProductImageData_` and the `get_product_image_data` POST event. It scans Products A:M for the exact SKU, reads column J, extracts the Drive file ID, uses `DriveApp.getFileById` under the Apps Script execution identity, validates MIME/size, and returns base64 only to the authenticated Worker. It does not change Drive sharing. The deployed Apps Script version still cannot be confirmed through the available connectors.
- Worker image endpoint changed from the fixed test-recipient PSID to a supplied `psid` plus exact `sku`. Before reading/sending an image, it asks Apps Script to verify that the PSID matches recent inbound Page activity, checks the Messenger 24-hour response window, and uses the existing R2 idempotency marker to prevent duplicate or uncertain retries.
- Production Worker Version 15 deployed at 100% traffic. Version ID: `44281cbf-c047-43c5-9fb4-5597d32841ee`; deployment ID: `63475cff-f42b-49f6-b2d2-9a2ae67bd7e9`. Readback confirms all existing bindings retained: Apps Script URL, all five secret bindings by name (values redacted/write-only), Browser Rendering v2 and the invoice R2 bucket. Workers Logs/Traces remain enabled.
- Worker source syntax compilation and seven static safety checks passed. The repository Node test file was updated to cover customer-scoped PSID verification, but the complete Node test script has not been executed in this environment.
- Existing Botpress HTTP tool `send_product_image_test_recipient_only` was updated in Draft (same ID, no duplicate): label now indicates verified Messenger customer, required inputs are exact `sku` and `psid`, and JSON body binds `{{sku}}` and `{{psid}}`. API-key auth remains configured; readiness reports `ready: true`, `executed: false`. No outbound request was made, so authentication and send success remain unverified.
- Product Inquiry Playbook Draft now reads the Messenger PSID from `@event.tags.user['messenger:id']`, calls the existing image tool once for the exact matched SKU on Messenger only, does not expose raw Drive URLs or change Drive permissions, and only claims success after a successful tool result. Failures route to Playbook 12 without retry.
- Botpress Messenger remains Draft-enabled only; production still reports `delivery_enabled_no_published_agent` and `publishedDefinitionStatus: missing`. No Botpress publish occurred.
- No Messenger image was sent, no customer was contacted, no Google Sheet was modified, no Drive permission was changed, no Telegram message was sent, and no GitHub Actions workflow ran.
- Remaining validation dependencies: confirm the existing Apps Script Web App is deployed with the current PR #2 `Code.gs` containing the `get_product_image_data` handler; then execute one approved test to a currently active Messenger test sender. Publishing the Botpress agent is a separate production action and requires explicit approval because it activates the whole bot, not only image sending.

## Production integration verification — 2026-12-19 (latest)

- Production Cloudflare Worker Version 16 (`624916f4-b254-452c-90bd-a50c9014eec2`) is deployed at 100% traffic under deployment `32b23782-d170-4bcd-8860-4d6b54b896c6`. It was uploaded from PR #2 branch `customer-catalog-validation-2026-12-19` at commit `7780fd919932c0f39cd24cd9a8f24743a1f7ebcd`.
- Worker Version 16 fixes the two verified production contract mismatches: `/invoice` success responses now return `orderId` and `invoiceNumber` required by Invoice.gs; Meta payment-proof webhook sends the image URL using `imageUrl`, matching Code.gs.
- Version 16 readback confirms the Apps Script URL, five secret bindings by name, Browser Rendering v2 and `INVOICE_BUCKET` -> `shwe-mya-invoices` are retained. Secret values were not read. Worker source readback matches the PR branch source apart from two trailing carriage-return characters.
- The Worker architecture readback shows Browser Rendering, the invoice R2 bucket and its workers.dev entry point. Logs and traces remain enabled.
- Read-only R2 listing under `invoices/` still returns zero objects. No synthetic PDF or R2 object was created; no real invoice PDF has yet been verified.
- Botpress Draft remains at revision 1797682942677 after the internal invoice-status section was updated. Readiness was 4/4 mandatory checklist items, 13 playbooks and 34 tools. Messenger remains Draft-enabled but the published agent definition is missing. The product image HTTP tool reports `ready: true`, `executed: false`.
- Botpress live readback found no conversations explicitly tagged `messenger`, but recent live conversation history includes inbound user messages dated 2026-12-15 with channel `unknown` and the agent's temporary-unavailable reply; an inbound event path appears to reach Botpress, although exact source attribution cannot be proven. Messenger channel reports `delivery_enabled_no_published_agent`. The Worker Meta webhook itself does not forward general message text to Botpress; it relays PSID/activity and payment-proof metadata to Apps Script. Do not add a duplicate Worker-to-Botpress relay without evidence it is required. Publishing would activate replies for all Page conversations, not only the approved test account.
- Apps Script Code.gs/Invoice.gs deployment remains user-reported. The active deployment version, Script Properties and real execution cannot be independently read back. Worker-to-Apps-Script event names and payload fields were source-checked, but live authenticated calls were not executed.
- GitHub PR #2 remains open, Draft and unmerged. The changed Worker source passed JavaScript syntax compilation and seven pre-deployment static checks. The full `npm run test:adapters`, repository typecheck and ADK build are still unverified; available GitHub Actions runs failed before steps or have no run for the current head.
- No payment callback, customer message, image delivery, Telegram notification, invoice PDF generation, R2 write, or invoice Messenger send was executed. No Botpress publish or PR merge occurred.
- Remaining gates: establish the correct Botpress native Messenger webhook ID/authorized Runtime token through a secure supported configuration; verify the active Apps Script deployment and Script Properties; use a real staff-confirmed Paid order (with owner authorization) for Invoice PDF/R2/Messenger E2E; complete the repository test suite before marking PR #2 ready or merging.
