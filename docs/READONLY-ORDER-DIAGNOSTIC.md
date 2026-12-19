# Read-only Production Orders diagnostic

Status: prepared source patch only. Not deployed. Not connected to the live Botpress agent.

## Purpose

Provide a tightly scoped diagnostic that can:

1. Validate the Messenger PSID passed from the trusted Botpress event tag.
2. Read and compare exactly \`Orders!A1:T1\` against the approved 20-column schema.
3. Only when the schema matches, search existing rows by PSID plus SKU and quantity, with optional phone and preferred delivery date cross-checks.
4. Return only minimal order status fields. Never return the raw PSID, phone, address, customer name, or signature.

## Security model

- Botpress must source PSID only from \`event.tags.message['messenger:senderId']\`.
- If \`event.tags.user['messenger:id']\` is present, it must match the message sender PSID.
- Require the real Messenger channel; never use \`@user.id\`, \`@conversation.id\`, Telegram IDs, Preview IDs, or customer-supplied IDs.
- The Cloudflare endpoint requires a new dedicated secret, \`BOTPRESS_READONLY_DIAGNOSTIC_API_KEY\`. Do not reuse the product-image API key.
- Cloudflare signs the internal Apps Script request with HMAC-SHA256 using the existing \`APPS_SCRIPT_WEBHOOK_SECRET\`; the raw secret never leaves Cloudflare.
- Apps Script rejects stale signatures (two-minute window) and performs only spreadsheet reads.
- The diagnostic dispatch must run before the existing \`LAST_WEBHOOK_HIT\` Script Property write in \`doPost(e)\`; otherwise even the diagnostic request would create a side effect.
- No caching, retries, automatic repair, sheet writes, Telegram messages, Messenger messages, or order appends.

## Files

- \`integrations/apps-script/ReadOnlyOrderDiagnostic.gs\`: add as a new Apps Script file.
- \`integrations/cloudflare/readonly-order-diagnostic.patch.js\`: add helper functions to the existing \`shwe-mya-invoice\` Worker.

## Apps Script integration

Add this at the very beginning of the existing \`doPost(e)\`, before the current \`PropertiesService.getScriptProperties().setProperty('LAST_WEBHOOK_HIT', ...)\` line:

\`\`\`javascript
const diagnosticResponse = maybeHandleReadOnlyOrderDiagnostic_(e);
if (diagnosticResponse) return diagnosticResponse;
\`\`\`

Do not create a second \`doPost\` function. Do not replace the rest of the existing webhook logic.

The helper reads the existing Script Property \`APPS_SCRIPT_WEBHOOK_SECRET\`. It reads \`Orders!A1:T1\` and compares the exact schema below. If any header differs or is duplicated, it stops before reading order rows.

## Cloudflare integration

1. Add the helper functions from \`integrations/cloudflare/readonly-order-diagnostic.patch.js\`.
2. Extend the existing route allowlist to include only \`POST /readonly/order-diagnostic\`.
3. Select \`env.BOTPRESS_READONLY_DIAGNOSTIC_API_KEY\` as the expected API key for this route. Keep \`BOTPRESS_IMAGE_API_KEY\` exclusive to \`/send-product-image\`.
4. After the existing API-key check, parse the JSON body and call \`handleReadOnlyOrderDiagnostic_(env, body)\`.
5. Add the new Worker secret \`BOTPRESS_READONLY_DIAGNOSTIC_API_KEY\` using a fresh random value. Do not put its value in source code, GitHub, Notion, or chat.

Router logic to add:

\`\`\`javascript
// Add to the POST allowlist:
url.pathname !== '/readonly/order-diagnostic'

// Select the route-specific key:
const expected = url.pathname === '/send-product-image'
  ? env.BOTPRESS_IMAGE_API_KEY
  : url.pathname === '/readonly/order-diagnostic'
    ? env.BOTPRESS_READONLY_DIAGNOSTIC_API_KEY
    : env.APPS_SCRIPT_WEBHOOK_SECRET;

// Add after API-key verification:
if (request.method === 'POST' && url.pathname === '/readonly/order-diagnostic') {
  let data;
  try { data = await request.json(); }
  catch (_) { return json({ success: false, reason: 'invalid_json' }, 400); }
  const result = await handleReadOnlyOrderDiagnostic_(env, data);
  return json(result.body, result.status);
}
\`\`\`

## Botpress integration gate

The current connected Botpress MCP exposes HTTP tool create/update fields but does not expose a secure API-key-auth configuration field. Therefore do not create an unauthenticated Botpress tool or put a secret in a plain header/query parameter. Before connecting Botpress, use a supported secure API-key auth field for the new tool, or expose an equivalent approved secret-binding mechanism. The tool must send:

- \`psid\`: trusted event tag only.
- \`sku\`: exact SKU.
- \`quantity\`: positive whole number.
- \`phone\`: optional cross-check, only from the current conversation's confirmed customer phone.
- \`deliveryDate\`: optional cross-check, only from the confirmed checkout value.

The tool description must say: read-only only; never append/update/delete; never retry an uncertain call; never reveal raw PSID or phone.

## Exact Orders schema

| Column | Required header |
|---|---|
| A | Order ID |
| B | Customer ID |
| C | Customer Name |
| D | Telegram/User ID |
| E | Products |
| F | Quantity |
| G | Subtotal |
| H | Delivery Fee |
| I | Total |
| J | Address |
| K | Order Status |
| L | Created At |
| M | Notification Sent |
| N | Notified At |
| O | Phone Number |
| P | Preferred Delivery Date |
| Q | Preferred Delivery Time |
| R | Messenger PSID |
| S | Last Customer At |
| T | Order Line Snapshot JSON |

## Safe response contract

- \`headerCheck.matches=false\`: stop. Do not search rows and do not repair the sheet.
- \`headerCheck.matches=true\`: header is confirmed; only then read rows.
- \`psidCheck.formatValid=true\`: the supplied PSID has a valid numeric shape. It does not by itself prove the source; Botpress must use the trusted event tag and compare the user tag when present.
- \`orderSearch.matchCount=1\`: one existing order line matched the PSID, SKU and quantity (plus any supplied optional cross-checks).
- \`matchCount>1\`: ambiguous; staff must review.
- \`matchCount=0\`: no exact row match was found under this search; this is not permission to append.
- \`manualReviewRowNumbers\` non-empty: a PSID-matched row had a missing or invalid line snapshot; staff must inspect it.

## Deployment and verification

Not authorized or performed in this preparation:

- No Apps Script source was changed or deployed.
- No Cloudflare Worker source or secret was changed.
- No Botpress tool or playbook was changed.
- No production sheet was read or written by this new endpoint.
- No order was appended, retried, or modified.
- No Messenger or Telegram message was sent.

Before production use, inspect the exact active Apps Script source and deployment version, merge the helper into that source, add the Worker route and secret, then configure the Botpress tool with secure API-key authentication. Verify first with a dedicated non-customer test PSID and a read-only test row. Only after those checks should the actual customer diagnostic be run.