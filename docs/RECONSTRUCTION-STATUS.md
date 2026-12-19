# Reconstruction status

## Verified from the captured Botpress Draft

- Agent: Shwe and Mya AI Assistant.
- Draft revision captured: 1797527307500.
- All 13 playbook specifications and the original tool inventory were read and archived.
- Knowledge file inventory reports zero files.
- Original Studio Draft Google Sheets actions were visible in metadata, but no spreadsheet action was executed.
- The existing production bot remains the reference and was not modified.

## Added to GitHub

- Full playbook archive and non-secret agent configuration snapshot.
- Initial ADK v2 scaffold: `package.json`, `tsconfig.json`, `.gitignore`, and `agent.config.ts`.
- Conservative customer conversation entry point at `src/conversations/customer.ts`.
- Catalog A:M row mapper, read-only catalog port, sequential name-first/category fallback, exact-SKU lookup, and customer-safe product inquiry projection.
- Delivery Rate A:F row mapper, read-only delivery-rate port, exactly-one-read quote orchestration, route identity validation, billable-weight rounding, and demo-rate fail-closed rule.
- Basket total logic, currency guardrails, sale-aware ¥8000 free-delivery rule, immutable Orders column T snapshot creation/parsing, and snapshot-only invoice text formatting.
- Guarded pending-order and minimal handover adapter contracts; no concrete external adapters are wired.

## Development Bot state

- A separate Botpress development copy was created from the captured production Draft definition and renamed **Shwe & Mya Development Assistant**.
- Google Sheets integration is installed on the development copy but remains `needs_setup`; user OAuth/configuration is required.
- Messenger channel is installed on the development copy but remains `needs_setup`; user Meta sign-in and test Page selection are required.
- The 13 copied production playbooks were removed from the development copy. Their original text remains in the GitHub archive.
- Two copied production HTTP request tools were removed from the development copy.
- Instructions and escalation settings were changed to development-only guardrails.
- A search confirmed the private Production spreadsheet ID and removed HTTP tool identifiers are absent from the development definition.
- No production data, real Messenger Page, or Telegram group has been accessed by the development copy.

## Not yet implemented or verified

- TypeScript typecheck or ADK build. No dependencies have been installed.
- Exact pinned runtime/toolchain versions and lockfile.
- ADK CLI / Dev Console link between this repository and the development copy.
- A test Facebook Page and a test spreadsheet configured in the development copy.
- Google Sheets runtime adapters and verified action schemas. The development integration remains `needs_setup`.
- Read-only catalog and delivery-rate calls against test data.
- Concrete Order/Payment sheet adapters, PDF invoice generation/delivery, Drive proof storage and seven-day cleanup, Telegram test notification, and live human-handover integration.
- Automated tests/evals and development-bot validation.

## Safety and cost controls

- `agent.json` and `agent.local.json` are absent. This repository is not linked to the production bot.
- Environment files, credentials, and private production spreadsheet identifiers remain out of Git.
- No GitHub Actions, Codespaces, package install, build, tests, Cloudflare deployment, or Botpress publish/deploy.
- Workspace AI spend was unchanged after creating the development copy. Free workspace bot quota now reports 3/3 used.
- No Production Google Sheets reads or writes; no Messenger or Telegram messages.
- The development copy has strict guardrails and no copied production playbooks or HTTP request tools.

This is a partial source implementation scaffold, not a claim that the ADK bot is complete or runnable. The original Botpress agent remains the production reference.
