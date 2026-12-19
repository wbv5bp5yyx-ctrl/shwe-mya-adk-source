# Secure read-only order diagnostic — implementation

Branch: \`readonly-order-diagnostic-implementation\`

## Request flow

Botpress authenticated HTTP tool → Cloudflare Worker \`POST /botpress/secure\` → HMAC-signed Apps Script event \`read_only_order_diagnostic\` → Production Orders read-only lookup.

The existing Botpress HTTP tool has \`authType: apiKey\` and uses the existing Cloudflare secret binding \`BOTPRESS_IMAGE_API_KEY\`. Its API-key authentication is preserved when the Draft tool is updated. The same key currently protects the product-image send capability; no new credential is embedded in plain headers, query parameters, source code, or chat. The new Worker route is action-allowlisted and the diagnostic branch performs reads only.

## PSID validation

- Botpress must provide both \`event.tags.message['messenger:senderId']\` and \`event.tags.user['messenger:id']\` from the current Messenger event.
- Cloudflare and Apps Script both require numeric PSIDs and exact equality.
- Apps Script then verifies that the PSID exists in the recent Meta-signed inbound activity cache using the existing read-only \`getMessengerActivity_()\` helper.
- The raw PSID is never returned.
- If either tag is absent, invalid, different, or not confirmed by Meta activity, the diagnostic stops before reading Orders.

## Sheet validation and lookup

- Read exactly \`Orders!A1:T1\`; compare all 20 exact headers.
- If any header differs or duplicates exist, stop before reading data rows.
- If headers match, read the Orders rows and match Messenger PSID, phone, preferred delivery date, and immutable snapshot line SKU + quantity.
- The snapshot schema is the existing invoice snapshot object: \`version: 1\`, \`lines: [{sku, quantity, ...}]\`.
- Return only order ID, product summary, quantity, total, status and delivery date/time. Never return customer name, address, phone, or raw PSID.
- No append/update/delete/clear/insert, no retry, no Telegram or Messenger messages, no cache/property writes.

## Botpress tool

The existing Draft HTTP tool \`send_product_image_test_recipient_only\` is reused so its already-configured \`apiKey\` authentication remains intact. Its new action selector supports:
- \`send_product_image\`: same image-delivery behavior as before.
- \`read_only_order_diagnostic\`: the new read-only lookup.

The Published tool and Published agent are not changed. The Draft tool remains unpublished until explicitly approved.

## Apps Script integration

\`apps-script/Code.gs\` now dispatches \`maybeHandleReadOnlyOrderDiagnostic_(e)\` before the existing \`LAST_WEBHOOK_HIT\` Script Property write. This is necessary because that write would otherwise make the diagnostic non-read-only.

The handler uses existing Script Property \`APPS_SCRIPT_WEBHOOK_SECRET\` to verify a two-minute HMAC request. It uses existing \`getMessengerActivity_()\` to verify recent Meta activity. It reads Orders only.

**Apps Script deployment is not performed by this repository patch.** The updated Code.gs must be copied/deployed as a new Web App version before the Worker diagnostic can return a confirmed result. No production Sheet operation is run until then.

## Deployment state (2026-12-19)

- Cloudflare Worker Version 17 (`2d1aa0e2-9b18-4a90-8a05-e47fdc8768bc`) is deployed to 100% traffic. Deployment ID: `6f169b22-e102-4807-a620-15572993f1e9`.
- The deployed Worker retains all prior bindings: Apps Script URL and secret, Botpress image API key, Browser Rendering v2, invoice R2 bucket, Meta App ID/secret, verify token, and Page Access Token.
- The new route uses the existing Botpress API-key authentication already stored on the current Botpress HTTP tool. No secret was added to a plain header, query string, repository, or chat. The existing key is shared with the product-image route because the MCP cannot create a separate stored API-key credential; the Worker action allowlist keeps the diagnostic branch read-only.
- Botpress Draft tool `send_product_image_test_recipient_only` was updated to a two-action Worker client; its `authType: apiKey` remains present. Readiness check returned `ready=true`, no issues. Draft revision: `1797696146617`.
- Draft Playbook 03 now specifies dual PSID tag equality, recent Meta activity validation, exact A:T header gate, snapshot SKU/quantity matching, and no-write behavior. Draft Playbook 01 now passes `action=send_product_image` to preserve the existing image flow.
- The Worker endpoint is deployed, but the Apps Script Web App still needs the updated Code.gs deployment. The Botpress changes are Draft-only and are not published. No live PSID tag values have yet been compared, no authenticated diagnostic call has been made, and no Production Orders read has been performed.

## Current customer lookup parameters from the live trace

- SKU: \`SM-008\`
- Quantity: \`2\`
- Phone: \`08262827\`
- Preferred delivery date: \`12.3.2027\` (12 March 2027, day-first)
- Search uses PSID plus all four order identifiers; no Order append is permitted.

## Validation / deployment

- Static syntax check required for Code.gs and Worker.
- Cloudflare Worker route deployment is isolated to the new route and reuses the existing Botpress API-key secret. Existing routes and bindings must remain unchanged.
- No diagnostic call is permitted until Apps Script Web App deployment is updated and Botpress Draft tool references both PSID tags.
- No Botpress publish, customer message, order append, or production sheet mutation is part of this implementation.

## Follow-up implementation state — dedicated key and Botpress credential blocker (2026-12-19)

A dedicated diagnostic credential and endpoint have now been created without changing the product-image authentication:

- Cloudflare secret binding `READONLY_DIAGNOSTIC_API_KEY` was added. Secret values are not stored in GitHub or Notion.
- Dedicated endpoint: `POST /botpress/diagnostic`. It validates the same strict PSID equality, recent Meta activity, exact Orders header schema, and read-only row-match rules.
- Cloudflare Worker Version 20 (`8d9a9397-acdf-4c71-8df6-29bb3b26b4b1`) is deployed at 100% traffic. Deployment ID: `869e6b1a-e366-4159-8a03-223059781e1a`.
- Version metadata enables query-string redaction. No diagnostic key is embedded in the repository or response text.
- The previous `/botpress/secure` and product-image route continue to use `BOTPRESS_IMAGE_API_KEY`; the product-image tool was not edited.

**Botpress credential configuration is currently blocked by the connected management API.** Its `create_http_tool` operation rejects API credentials in static headers (`credential_header_not_allowed`) and query parameters (`credential_query_not_allowed`), and the exposed create/update schemas do not provide an API-key authentication setter. The existing Botpress HTTP tool's stored credential is hidden and cannot be copied to a new tool. Therefore no separate Botpress diagnostic tool was created and no Playbook 08 reference was changed.

## Messenger PSID binding findings

- Live conversation metadata confirms channel `messenger`.
- Botpress's official Messenger documentation confirms the tag names `event.tags.message['messenger:senderId']` and `event.tags.user['messenger:id']`.
- The last live runtime call still recorded both tool inputs as empty strings. The current published tool therefore did not receive usable PSIDs. The separate Worker endpoint is ready to reject missing/mismatched values, but Botpress-side runtime binding still needs a working direct-variable mapping.
- Do not use a Botpress user ID, conversation ID, Telegram ID, customer-supplied ID or guessed value as a fallback.

## Verification status

- Worker Version 20 deployment and the separate secret binding are confirmed.
- The Botpress credential attachment is not complete.
- The direct Messenger tag interpolation has not been runtime-tested because a new authenticated Botpress tool could not be created.
- No PSID gate passed, no Apps Script diagnostic ran, no `Orders!A1:T1` read occurred, and no order rows were searched.
- No production order was appended, edited or deleted; no Telegram/Messenger notification or invoice was sent.
