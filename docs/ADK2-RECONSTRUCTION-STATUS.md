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

## Additional source and destination blockers

- The source `agent.json` project link points to the existing Production Bot. It is required for ADK project identity and makes Production the default deploy target; this branch's workflow intentionally excludes `adk deploy`. Never run deploy without separate explicit approval.
- The current Production LLM provider/model selection was not exposed by the available read-only Botpress metadata calls. `defaultModels` is not guessed or pinned.
- The configured Apps Script Web App URL is hidden by the Botpress tool-inspection API; the ADK configuration key `appsScriptWebAppUrl` must be populated in the destination account.
- Secret values are not copied. Destination setup requires `HANDOVER_WEBHOOK_SECRET`, `APPS_SCRIPT_WEBHOOK_SECRET`, and `IMAGE_API_KEY` to be configured securely.
- Google Sheets, Messenger and Telegram integration dependencies/configuration are Cloud-side. The captured Draft shows Messenger and Telegram enabled but operational delivery unverified; Webchat Classic is delivery-enabled but unmanaged in the Draft. No channel is connected by this source branch.
- The captured Google Drive MCP servers have expired authentication and are not required for the customer workflow; do not enable them by default.
- The captured Draft has six structured FAQs and zero Knowledge files. Native Desk escalation is disabled; fixed Apps Script human-handover notification remains the intended route.
- Promotion values other than exact `No` remain staff-confirmation-only. No unverified promotion price is calculated or displayed.
- Payment-proof intake still depends on the Meta Page webhook and Apps Script/Worker relay. The source contains the relay code, but Meta subscription state and live delivery were not verified.
- The existing Apps Script notification trigger is reported by the user as installed, but trigger state and deployed Code.gs hash cannot be read through the available connectors.
- ADK archive import does not migrate Botpress Cloud-side integration configuration, channel connections, Tables rows, Knowledge data or Conversations. These require separate destination-account setup and controlled cutover.
- No production Botpress publish, Cloudflare deploy, Apps Script deploy, Sheet write, Messenger send, Telegram send, or payment/order test was performed.


## ADK-native workflow mapping — 2026-12-23

- Added `src/conversations/adkPlaybookOverrides.ts` with 12 ADK-native customer workflow instruction sets. The 13th captured playbook, the internal Admin Production Sheet Header Read Test, remains archived but is excluded from customer routing.
- `workflowCatalog.ts` now returns ADK-native overrides, not legacy Botpress playbook bodies containing unavailable `@gsheets_*` and HTTP tool references. The original 13 JSON playbooks remain preserved for audit/source traceability.
- Added the 10th ADK tool, `lookupDeliveryRate`, for route-only inquiries. It reads Delivery Rate A:F once, requires one exact active route, redirects Myanmar-to-Japan and does not calculate a fee without product weights/quantities. Basket quotes continue through `quoteVerifiedDelivery`.
- Added tests for route-only lookup and the absence of legacy Botpress tool references in all 12 customer-facing overrides. Tests have not run because GitHub Actions jobs failed before any steps appeared and logs were unavailable.
- GitHub Actions runs observed: 51136447958, 51136454987, 51137144864, 51137155425, 51137282139, 51137365193, 51137403824. Each ended in failure with an empty job-step list and no downloadable job logs. The workflow's npm cache setting was removed because the repository has no lockfile yet; no successful run is available to verify the repair.
- Current workspace connector exposes only the original Botpress workspace. No separate Account B workspace is connected, so importing/creating a Backup Bot there is currently blocked.
- The current Production LLM/defaultModels choice remains unavailable from read-only metadata. Payment-proof delivery still depends on the Meta Worker webhook and Apps Script notification trigger, neither of which can be verified or reconfigured through the available access.

## GitHub Actions quota workaround — 2026-12-23

- User clarified that GitHub Actions usage is exhausted on the account; CI is not a usable execution environment.
- Removed the push trigger from `.github/workflows/validate-adk-source.yml`; it is manual-only to prevent repeated automatic runner failures. Other existing validation workflows were already manual-only.
- Added `scripts/export-adk.mjs` and `npm run export:backup`. On a Node.js 22+ machine with npm network access, this generates a local lockfile, installs pinned dependencies, verifies CLI/runtime versions, runs adapter tests and TypeScript typecheck, runs `adk check`, `adk build`, then `adk export dist/shwe-mya-adk-backup.adk --no-config`. It deletes any stale output first and verifies the resulting archive is non-empty.
- Changed the npm export destination to `dist/shwe-mya-adk-backup.adk`; `dist/` is already gitignored.
- The new script passed `node --check` in the current container. Full execution is blocked here because DNS resolution to npm/GitHub is unavailable. No `package-lock.json` or `.adk` file has been generated; no claim of validated export is made.
- This route is source-only and does not invoke `adk deploy`, publish the Production Bot, change Apps Script/Cloudflare, write Production Sheets, or send Telegram/Messenger messages.


## Source hardening — 2026-12-23

- Staff notification processing is now bounded to 10 attempts per trigger run. Each row is isolated; one failure does not stop later rows. `SENDING` and `UNKNOWN` states prevent automatic retries when delivery may have occurred; preparation failures are marked `ERROR` for manual review.
- Order IDs are no longer generated by Apps Script. New Orders rows remain blank in column A until staff assigns an ID after review.
- Domestic packing buttons can use the immutable requestKey in Orders column T while the Order ID is blank. The callback locates exactly one snapshot row, then requires a staff-assigned Order ID that uniquely identifies the same row before applying packing fees or sending the quote.
- Product lookup now treats any explicitly supplied SKU as an exact lookup. Multiple name/category matches return `staff_check` `ambiguous_product_match` and are handed to staff; customer variant selection is no longer offered.
- Destination account configuration now requires `productSpreadsheetId` to be supplied outside source control. The previous Production spreadsheet ID default was removed from `agent.config.ts`.
- Offline tests were added for ambiguous lookup handling, spreadsheet-ID exclusion, bounded notification batches, failure isolation, no automatic Order ID generation, and requestKey-based packing callbacks.
- These source changes have been committed to the ADK reconstruction branch. The repository test suite, typecheck, ADK check/build, Apps Script runtime, real Telegram/Messenger delivery, Production Sheets writes, Worker deployment, and Botpress publish have not been run as part of this source-only update.
- Sale rows remain price-blocked because the approved Products A:M schema has no verified sale-price field. Do not invent a sale price or alter the Production sheet schema without owner approval.
- The Production Messenger Page still has no isolated Test Page. Do not publish the agent or send customer-facing tests without explicit owner approval.
