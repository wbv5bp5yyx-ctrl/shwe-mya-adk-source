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
- 113 entries across built-in, custom, integration and MCP tool types; current Draft readiness reports 36 tools available for the agent.
- Captures labels, descriptions, enabled state, references and integration/server names.
- Does not store API keys, OAuth tokens, HTTP tool secret values, or Botpress account credentials.

Additional current Draft configuration has been captured: global instructions/guardrails, identity, escalation, Messenger + Telegram channel state, MCP server state, six FAQs, Knowledge inventory and publish-readiness. Messenger and Telegram are enabled in the Draft but their operational delivery is unverified. Native Desk escalation is disabled. Knowledge file count is zero. The older agent-config.json is explicitly marked as a stale snapshot from revision 1797527307500.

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

- src/conversations/workflowCatalog.ts retains all 13 captured JSON playbooks, exposes a compact trigger index, and supports on-demand full-playbook loading. Global Production instructions and six FAQs are included in the conversation context.
- src/conversations/customer.ts uses the compact routing index and local playbook loader, then exposes nine ADK tools: playbook loader, product lookup, delivery quote, idempotent order submission, read-only order diagnostic, read-only order/payment status, domestic packing continuation, private product image and fixed human handover.
- Trusted message sender/user PSIDs must agree before recipient-bound actions. Conversation ID and confirmation message ID are captured in closures for idempotency; they are not model-supplied arguments.
- Expiry dates accept D.M.YYYY, D/M/YYYY, D-M-YYYY and ISO YYYY-MM-DD, validate real Gregorian dates, display as DD.MM.YYYY, and store ISO in order snapshots. Blank expiry remains non-blocking.
- Product inquiry keeps image availability when price or expiry needs staff confirmation; checkout remains strict. Promotion H=Yes/blank/invalid never receives an invented price and is routed to Admin. PSID and conversation identifiers are injected from trusted runtime context in closures rather than accepted as model arguments.
- src/tools/productLookup.ts performs a Product Name-first lookup, Category fallback after zero Product Name matches, exact-SKU lookup, and safe ambiguous-variant projection.
- src/tools/productImage.ts calls the private Worker image endpoint using the dedicated image API key and refuses retries after uncertain sends.
- src/tools/humanHandover.ts sends only the fixed human_handover event to Apps Script and refuses retries after uncertain outcomes.
- agent.config.ts declares environment-scoped URLs/spreadsheet configuration and optional secrets without embedding values.
- Product inquiry validation now permits a blank expiry date and does not require shipping weight merely to answer a product question.

## Remaining implementation blockers

1. Run the newly added tests for the 40-row chunk scan, two-consecutive-empty-chunk stop rule, B:E-only ambiguity candidates, exact row reread, blank-expiry product inquiry and domestic snapshot v2. The implementation is staged but tests have not been executed.
2. Validate order submission against the exact Orders A:T header row, immutable snapshot v1/v2, idempotency and one append attempt. PSID-empty idempotency is mocked only; verify that the connected Google Sheets findRows action returns blank-R matches correctly before enabling order creation.
3. Validate Japan domestic packing flow (H origin, I prefecture, J city, K:Q size rates, S:T Letter Pack), exact route matching, staff packing selection and customer continuation against the Apps Script/Worker source contract.
4. Run offline regression coverage for payment proof intake, staff-only Confirm/Reject semantics, read-only payment/order status, cancellation/refund handover and trusted invoice request flow.
5. The source-level domestic quote contract is now reconciled: Worker /send-order-total calls Apps Script get_order_quote_for_messenger and validates the returned trusted quote. This is code inspection only; no deployed Worker/Apps Script versions or Messenger sends have been verified.
6. Reconcile the full 113-tool snapshot against the minimal ADK tools actually required. Install and configure only required integrations on the destination bot; ADK integration configuration is Cloud-side, not declared in agent.config.ts.
7. Generate and commit package-lock.json from the exact package pins, then run adapter tests, TypeScript typecheck, adk check, adk build, adk export --no-config, and a clean-account adk import validation.
8. Capture the current Production model/defaultModels selection; it was not surfaced by the available read-only metadata calls and is intentionally not guessed in agent.config.ts.
9. Decide the safe Account B project-link/bootstrap path. No agent.json binding to Production was created; adk check/export may require a destination-account link or a safe unlinked-project workflow.
10. Verify imported source can recreate the agent without deploying or connecting live customer channels. Do not treat an archive import as channel or Cloud data migration.

## Safety boundary

This branch is source-only. No Production Bot publish, Production Sheet write, Apps Script deployment, Cloudflare deployment, Messenger/Telegram connection change, customer message, staff notification, or invoice send was performed. Do not deploy this source to Production until every blocker above is closed and the owner separately approves the production cutover.