# Reconstruction status

## Verified from the captured Botpress Draft

- Agent: Shwe and Mya AI Assistant.
- Draft revision: 1797527307500.
- All 13 playbook specifications and the current tool inventory were read and archived.
- Knowledge file inventory reports zero files.
- Google Sheets actions `findRows`, `getValues`, `findRow`, and `getRow` are enabled in Draft metadata.
- Those Google Sheets actions report `liveStatus: connected` but also `requiresSetup: true`; actual action execution was not tested.
- The existing production bot remains the reference. No Botpress Draft changes were made.

## Added to GitHub

- Full playbook archive and non-secret agent configuration snapshot.
- Initial ADK v2 scaffold: `package.json`, `tsconfig.json`, `.gitignore`, and `agent.config.ts`.
- Conservative customer conversation entry point at `src/conversations/customer.ts`.
- Catalog A:M row mapper, read-only catalog port, name-first search orchestration, exact-SKU lookup, and customer-safe product projection.
- Delivery Rate A:F row mapper, read-only delivery-rate port, route validation, billable-weight rounding, and demo-rate fail-closed rule.
- Basket total logic, currency guardrails, free-delivery rule, payment-proof state, staff-only payment verification, and staff-assigned Order ID transitions.

## Not yet implemented or verified

- TypeScript typecheck or ADK build. No dependencies have been installed.
- Exact pinned runtime/toolchain versions and lockfile.
- Confirmed Messenger channel identifier and development-bot Messenger integration.
- A working Google Sheets runtime adapter. The current Botpress MCP tool details returned integration metadata but not action input/output schemas.
- Read-only catalog and delivery-rate calls against an approved development/test data source.
- Order/Payment sheet adapters, invoice generation, Drive proof storage and seven-day cleanup, Telegram staff notification, and human handover.
- Automated tests/evals and development-bot validation.

## Integration boundary

Botpress ADK v2 stores integration dependencies and configuration separately for each bot. The current Studio Draft's Google Sheets connection does not automatically prove that a separate ADK development bot has the same integration or configuration. The ADK docs describe development and production dependencies as separate cloud state.

Before wiring the adapter, create or designate a development-only Botpress bot, add Google Sheets and Messenger to that development bot, configure them there, and inspect the generated action schemas. Do not copy production credentials into Git. Do not link this repository to the existing production bot.

## Explicitly not done

- No Botpress Draft edits or publish.
- No Production Google Sheets reads or writes.
- No Telegram or Messenger messages.
- No GitHub Actions, Codespaces, package install, build, tests, Cloudflare deployment, or Botpress deployment.
- No new Botpress bot was created.

## Safety decisions

- `agent.json` is intentionally absent.
- `agent.local.json`, environment files, credentials, and private production spreadsheet identifiers must remain out of Git.
- The generic conversation channel matcher is temporary. Replace it with the confirmed Messenger channel identifier before development-bot testing.
- Catalog, route, payment, and notification failures must stop the transaction and request staff confirmation.
- A payment screenshot never changes payment status to Paid; only trusted staff verification can do so.

This is a partial source implementation scaffold, not a claim that the ADK bot is complete or runnable. The original Botpress agent remains the production reference.
