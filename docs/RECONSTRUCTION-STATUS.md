# Reconstruction status

## Verified from the captured Botpress Draft

- Agent: Shwe and Mya AI Assistant.
- Draft revision captured: 1797527307500.
- All 13 playbook specifications and the original tool inventory were read and archived.
- Knowledge file inventory reports zero files.
- The existing production bot remains the reference and was not modified.

## Added to GitHub

- Full playbook archive and non-secret agent configuration snapshot.
- Initial ADK v2 scaffold: `package.json`, `tsconfig.json`, `.gitignore`, and `agent.config.ts`.
- Conservative customer conversation entry point at `src/conversations/customer.ts`.
- Catalog A:M row mapper, read-only catalog port, sequential name-first/category fallback, exact-SKU lookup, and customer-safe product inquiry projection.
- Delivery Rate A:F row mapper, read-only delivery-rate port, exactly-one-read quote orchestration, route identity validation, billable-weight rounding, and fail-closed delivery rules.
- Basket total logic, currency guardrails, sale-aware ¥8000 free-delivery rule, immutable Orders column T snapshot creation/parsing, and snapshot-only invoice text formatting.
- Guarded pending-order and minimal handover adapter contracts; no concrete external adapters are wired.

## Development Bot state (verified 2026-12-19)

- A separate Botpress development copy exists: **Shwe & Mya Development Assistant**.
- Google Sheets integration is installed and `liveStatus: connected`.
- The read actions `getSelectedSpreadsheets`, `getAllSheetsInSpreadsheet`, `getValues`, and `findRows` are enabled and passed readiness checks with no reported issues.
- The readiness checks were metadata checks only; they did not execute any action or read spreadsheet rows.
- The ADK repository still has no concrete Google Sheets runtime adapter. The integration's action invocation contract has not yet been connected to the source runtime.
- Messenger and Telegram channels remain configured-but-disabled; their published channel definitions are missing.
- Messenger action readiness does not prove that the channel is live or can deliver customer messages.
- The Telegram integration inventory exposes typing indicators, not a send-message action.
- The development bot remains separate from the production agent.

## Not yet implemented or verified

- Concrete Google Sheets runtime adapters for Products A:M and Delivery Rate A:F.
- Actual read-only spreadsheet selection, tab/range inspection, and live product/delivery lookup through the ADK runtime.
- Concrete Orders and Payments sheet adapters, idempotency and staff-only payment verification persistence.
- PDF invoice generation, file storage, and customer delivery.
- Secure Drive image URL resolution, Messenger media attachment delivery, and image E2E proof.
- Concrete Telegram staff notification adapter and harmless staff-group notification E2E.
- TypeScript typecheck, ADK check/build, dependency installation, lockfile, and runtime tests.
- Automated unit/evaluation tests and isolated development-bot validation.
- Production integration, publication, and deployment remain out of scope until separately approved.

## Safety and cost controls

- `agent.json` and `agent.local.json` are absent. This repository is not linked to the production bot.
- Environment files, credentials, and private production spreadsheet identifiers remain out of Git.
- No GitHub Actions, Codespaces, package install, build, tests, Cloudflare deployment, or Botpress publish/deploy have been run.
- No Production Google Sheets reads or writes; no Messenger or Telegram messages.
- No Telegram Test Payment or staff Confirm/Reject test has been run.
- No customer-facing message has been sent.
- The development copy has strict guardrails and no copied production playbooks or HTTP request tools.

This is a partial source implementation scaffold, not a claim that the ADK bot is complete or runnable. The original Botpress agent remains the production reference.
