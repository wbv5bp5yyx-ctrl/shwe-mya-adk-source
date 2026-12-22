# ADK 2.0 full workflow reconstruction status

Updated: 2026-12-23
Source branch: adk2-full-workflow-reconstruction-2026-12-23
Production Bot Draft revision captured: 1797960375183

## Toolchain pins

| Component | Exact version | Reason |
|---|---:|---|
| ADK CLI package | @botpress/adk-cli@2.0.6 | Latest stable 2.0 CLI release found; 3.0 is beta |
| Runtime | @botpress/runtime@2.0.7 | Latest stable 2.0 runtime package found |
| Node.js | >=22.0.0 | ADK 2.0 quickstart requirement |
| TypeScript | 5.9.3 | Exact compiler pin |

CLI and runtime are separate dependencies and intentionally have independent version pins. No latest dependency tag remains in package.json.

## Production Draft capture

All 13 Production Draft playbooks were fetched at revision 1797960375183 and committed as JSON source under botpress-snapshot/playbooks/. The routing index is botpress-snapshot/playbook-index.json.

The sanitized tool inventory is botpress-snapshot/agent-tools.json:
- 113 entries across built-in, custom, integration and MCP tool types.
- Captures labels, descriptions, enabled state, references and integration/server names.
- Does not store API keys, OAuth tokens, HTTP tool secret values, or Botpress account credentials.

The 13 workflow groups are:
1. Admin read-only diagnostics
2. Product inquiry
3. Delivery inquiry
4. Order and checkout
5. Payment and payment proof
6. Preorder and special requests
7. Human handover and customer support
8. Business FAQ and store information
9. Order status and tracking
10. Cancellation and refund
11. Product recommendation and upselling
12. Language and conversation handling
13. System recovery

## ADK source changes already staged

- src/conversations/workflowCatalog.ts imports the 13 captured JSON playbooks and composes their routing and instruction text.
- src/conversations/customer.ts uses that catalog and exposes the current product lookup, product-image and human-handover tools.
- src/tools/productLookup.ts performs a Product Name-first lookup, Category fallback after zero Product Name matches, exact-SKU lookup, and safe ambiguous-variant projection.
- src/tools/productImage.ts calls the private Worker image endpoint using the dedicated image API key and refuses retries after uncertain sends.
- src/tools/humanHandover.ts sends only the fixed human_handover event to Apps Script and refuses retries after uncertain outcomes.
- agent.config.ts declares environment-scoped URLs/spreadsheet configuration and optional secrets without embedding values.
- Product inquiry validation now permits a blank expiry date and does not require shipping weight merely to answer a product question.

## Remaining implementation blockers

1. Rework the Google Sheets catalog reader to match the Production Draft's complete 40-row chunk scan, two-consecutive-empty-chunk completion rule, exact row preservation and fresh exact-row retrieval. The current adapter still reads a broad A:M range and is not yet behaviorally equivalent.
2. Complete order creation against Orders A:T with the immutable T snapshot, idempotency, one append attempt, and the Apps Script Order ID + Telegram notification lifecycle. Do not expose direct sheet write primitives to the model.
3. Complete Japan domestic packing flow (H origin, I prefecture, J city, K:Q size rates, S:T Letter Pack), exact route matching, staff packing selection and customer continuation.
4. Complete payment proof intake, staff-only Confirm/Reject semantics, read-only payment/order status, cancellation/refund handover, and trusted invoice request flow.
5. Resolve the current source integration gap: Apps Script Packing.gs calls Worker /send-order-total, but the Worker/source route contract and Apps Script event routing were not previously verified as compatible. Do not deploy either side until reconciled.
6. Reconcile the full 113-tool snapshot against the minimal ADK tools actually required. Install and configure only required integrations on the destination bot; ADK integration configuration is Cloud-side, not declared in agent.config.ts.
7. Generate and commit package-lock.json from the exact package pins, then run adapter tests, TypeScript typecheck, adk check, adk build, adk export --no-config, and a clean-account adk import validation.
8. Verify imported source can recreate the agent without deploying or connecting live customer channels. Do not treat an archive import as channel or Cloud data migration.

## Safety boundary

This branch is source-only. No Production Bot publish, Production Sheet write, Apps Script deployment, Cloudflare deployment, Messenger/Telegram connection change, customer message, staff notification, or invoice send was performed. Do not deploy this source to Production until every blocker above is closed and the owner separately approves the production cutover.