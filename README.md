# Shwe & Mya Botpress ADK 2.0 source

This branch reconstructs the Production Bot Draft as an ADK 2.0 source project. It is **source-only and not yet validated as a runnable backup**. It does not replace or modify the live Production Bot.

**Migration branch:** [adk2-full-workflow-reconstruction-2026-12-23](https://github.com/wbv5bp5yyx-ctrl/shwe-mya-adk-source/tree/adk2-full-workflow-reconstruction-2026-12-23)

## Multi-account backup and failover foundation

The separate planning branch [multi-account-backup-foundation-2026-12-23](https://github.com/wbv5bp5yyx-ctrl/shwe-mya-adk-source/tree/multi-account-backup-foundation-2026-12-23) adds:

- [Multi-account architecture, phases, safety rules and ChatGPT account 2 handoff](docs/MULTI_ACCOUNT_BACKUP_FOUNDATION.md)
- [Non-secret A/B/C/D account registry template](config/account-registry.example.json)

This is planning and source preparation only. No backup accounts are connected, no archive has been validated, and no bot has been deployed or connected to Messenger. Keep GitHub as the canonical source, keep B/C/D disconnected from Messenger, and require explicit approval before production changes.

## Toolchain pins

| Component | Exact pin |
|---|---:|
| ADK CLI | `@botpress/adk-cli@2.0.6` |
| Runtime | `@botpress/runtime@2.0.7` |
| TypeScript | `5.9.3` |
| Node.js | `22+` |

CLI and Runtime are pinned independently. The 3.0 prerelease line is intentionally excluded. `.nvmrc` and `.npmrc` define the Node/npm behavior. A committed lockfile is still pending the first source-only validation workflow run.

## Create the credential-free ADK backup without GitHub Actions

GitHub Actions is currently manual-only because the account's Actions usage limit is exhausted. From a machine with Node.js 22+ and internet access, download/clone this branch, open a terminal in the repository root, and run:

```bash
npm run export:backup
```

The script creates a local lockfile, installs the exact pinned dependencies, verifies the CLI/runtime pins, runs adapter tests and TypeScript typecheck, runs `adk check` and `adk build`, then executes `adk export dist/shwe-mya-adk-backup.adk --no-config`. It stops at the first failure and checks that the archive exists and is non-empty.

Output: `dist/shwe-mya-adk-backup.adk`.

This is an export only. It does not run `adk deploy`, publish the Production Bot, write to Production Sheets, send Telegram/Messenger messages, or change Apps Script/Cloudflare. The export excludes integration configuration and credentials; those must be configured securely in Account B after import.

## Captured Production Bot configuration

- 13 complete Production Draft playbooks, captured at revision `1797960375183`.
- Sanitized inventory of 113 Botpress tool entries; no secrets or credential values.
- Current global agent instructions and guardrails, identity, escalation settings, channel inventory, MCP server inventory, Knowledge inventory, six FAQs and publish-readiness metadata.
- The older `botpress-snapshot/agent-config.json` is a legacy capture from revision `1797527307500`; it is not the current agent configuration.
- Draft channel inventory: Messenger and Telegram enabled but operational delivery unverified; Webchat Classic delivery-enabled but unmanaged in the Draft. Native Desk escalation is disabled. Knowledge files: zero. Google Drive MCP authentication is expired and those servers are not enabled by default.

## ADK implementation

The full playbooks remain in `botpress-snapshot/playbooks/`. The conversation receives a compact customer-facing trigger index and loads ADK-native instructions for the selected playbook on demand. The internal Admin Header Test is retained in the capture but excluded from customer routing. Legacy Botpress tool references are replaced by the ADK tool contracts. Global instructions and the six structured FAQs are loaded into the customer conversation.

Ten ADK tools are exposed:

1. Load full Production playbook by exact ID.
2. Product lookup.
3. Basket delivery quote.
4. Route-only delivery rate lookup.
5. Idempotent order submission.
6. Read-only order diagnostic.
7. Read-only order/payment status.
8. Domestic packing continuation.
9. Private product image delivery.
10. Fixed human handover notification.

Key workflow rules implemented in source:

- Product Name column B is searched first; Category D is searched only after a completed zero-match name search. SKU lookup is exact.
- Product scans use 40-row chunks and stop after two consecutive empty chunks. Ambiguous candidates read B:E only; the selected variant is re-read from its exact A:M row.
- Expiry accepts D.M.YYYY, D/M/YYYY, D-M-YYYY and ISO dates, validates real Gregorian dates, displays DD.MM.YYYY and stores ISO in order snapshots. Blank expiry does not block inquiry.
- Product inquiry may send a safe image even if price or expiry requires staff confirmation. Expired products are not offered. Wholesale price, weight, SKU and internal row numbers are not customer-facing.
- Order submission checks the exact Production Orders A:T header row, uses immutable snapshot v1/v2, a confirmation-message-scoped idempotency key and one append attempt. Apps Script remains responsible for Order ID generation and staff notification.
- Japan domestic packing uses H origin, I prefecture, J city and K:Q/S:T fees. The Worker `/send-order-total` → Apps Script `get_order_quote_for_messenger` trusted quote contract is reconciled at source level.
- Recipient-bound actions receive trusted Messenger identifiers through closures; sender and user PSID tags must agree. The Worker independently checks recent Page activity and the messaging window.
- Myanmar-origin per-kg delivery requests are redirected to the Shwe & Mya Store page. Promotions other than exact `No` remain staff-confirmation-only.

## Destination setup still required

The following values are intentionally not committed:

- `HANDOVER_WEBHOOK_SECRET`
- `APPS_SCRIPT_WEBHOOK_SECRET`
- `IMAGE_API_KEY` (maps to the Worker binding `BOTPRESS_IMAGE_API_KEY`)
- `appsScriptWebAppUrl` configuration

The Botpress tool-inspection API hides the existing Apps Script Web App URL. The current Production LLM model/defaultModels selection was not exposed by available read-only metadata and is not guessed. `agent.json` now links this source project to the existing Production Bot for ADK CLI operations. This is project metadata only; it did not modify or deploy the Bot. Never run `adk deploy` without separate explicit approval.

Google Sheets, Messenger and Telegram integration dependencies/configuration are Cloud-side and must be set up separately in the destination account. ADK archive import does not migrate channel connections, integration credentials/configuration, Tables rows, Knowledge data or Conversations.

## Validation status

- Adapter regression tests cover 40-row scans, candidate-only reads, exact row rereads, expiry normalization, sale-item image availability, domestic snapshot v2, blank-PSID duplicate lookup, exact delivery-rate lookup and ADK playbook routing without legacy tools.
- The tests and TypeScript typecheck have **not** been run in this environment.
- GitHub Actions is currently manual-only because the account's Actions usage limit is exhausted; the push trigger was removed to prevent repeated failed runs.
- `scripts/export-adk.mjs` and `npm run export:backup` now provide a local, one-command pipeline: generate a lockfile, install the exact pinned dependencies, verify versions, run adapter tests and typecheck, run `adk check` and `adk build`, then export a credential-free `.adk` archive.
- The export script's JavaScript syntax was checked locally, but its dependency installation and ADK commands have not run because this execution environment cannot resolve npm/GitHub network hosts. No lockfile or `.adk` archive exists yet. A clean Account B import and end-to-end validation remain pending.
- No Production Bot publish, Production Sheet write, Apps Script deploy, Cloudflare deploy, Messenger/Telegram send, payment test or live order test was performed.

See [`docs/ADK2-RECONSTRUCTION-STATUS.md`](docs/ADK2-RECONSTRUCTION-STATUS.md) for detailed blockers and next validation steps.

## Official references

- [Botpress ADK v2 introduction](https://docs.botpress.com/adk-v2/get-started/introduction/)
- [ADK CLI reference](https://docs.botpress.com/adk-v2/cli/cli-reference/)
- [ADK project setup](https://docs.botpress.com/adk-v2/setup/project-setup/)
- [ADK configuration](https://docs.botpress.com/adk-v2/setup/configuration/)
- [ADK CLI npm package](https://www.npmjs.com/package/@botpress/adk-cli)
- [Botpress Runtime npm package](https://www.npmjs.com/package/@botpress/runtime)
