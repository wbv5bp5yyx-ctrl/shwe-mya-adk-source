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
- `src/adapters/googleSheetsReaders.ts`: read-only Products A:M and Delivery Rate A:F adapter classes. They use an injected `getValues` client, validate the response, map rows, and filter exact SKU / partial product name / partial category locally.
- Basket total logic, currency guardrails, sale-aware ¥8000 free-delivery rule, immutable Orders column T snapshot creation/parsing, and snapshot-only invoice text formatting.
- Guarded pending-order and minimal handover adapter contracts; no concrete Orders/Payments or Telegram external-service adapters are wired.

## Development Bot state (verified 2026-12-19)

- A separate Botpress development copy exists: **Shwe & Mya Development Assistant**.
- Google Sheets integration is installed and `liveStatus: connected`.
- The read actions `getSelectedSpreadsheets`, `getAllSheetsInSpreadsheet`, `getValues`, and `findRows` are enabled and passed readiness checks with no reported issues.
- The readiness checks were metadata checks only; they did not execute any action or read spreadsheet rows.
- The ADK repository is not linked to the Development Bot; generated integration dependency metadata/types are not available in the repo.
- The adapter's injected client is not yet bound to the actual ADK Google Sheets action.
- Messenger and Telegram channels remain configured-but-disabled; their published channel definitions are missing.
- Messenger action readiness does not prove that the channel is live or can deliver customer messages.
- The Telegram integration inventory exposes typing indicators, not a send-message action.
- The development bot remains separate from the production agent.

## Existing Cloudflare invoice Workers

- Read-only Cloudflare inspection confirms both production and test invoice Workers are deployed, with separate R2 buckets.
- Their code includes PDF rendering, R2 storage, Messenger attachment sending, and Meta webhook handling.
- The invoice endpoint does not independently validate that supplied invoice lines came from Orders column T or that Paid status came from the Payments sheet.
- No Worker route was invoked and no R2 object, Worker code, secret, binding, or deployment was changed.

## Tests performed

- Isolated TypeScript compilation of `src/adapters/googleSheetsReaders.ts` against matching domain/port contracts passed.
- Isolated adapter smoke tests passed for Product Name partial matching, Category partial matching, exact SKU matching, Delivery Rate A:F mapping, malformed response rejection, and permission-error fail-closed behavior.
- This was a focused harness, not a full repository typecheck and not an ADK build.
- No actual Google Sheets action was executed; no spreadsheet rows were read.

## Not yet implemented or verified

- Direct ADK integration action binding and actual read-only spreadsheet selection/inspection.
- Actual live product/delivery lookup through the Development Bot runtime.
- Concrete Orders and Payments sheet adapters, idempotency and staff-only payment verification persistence.
- Existing production/test Cloudflare invoice Workers provide PDF rendering, R2 storage, and Messenger send code; trusted Orders column T and staff-verified Payments integration remains missing.
- Secure Drive image URL resolution, Messenger media attachment delivery, and image E2E proof.
- Concrete Telegram staff notification adapter and harmless staff-group notification E2E.
- Full-repository TypeScript typecheck, ADK check/build, dependency installation, lockfile, and runtime tests.
- Automated full-domain unit/evaluation tests and isolated development-bot validation.
- Production integration, publication, and deployment remain out of scope until separately approved.

## Safety and cost controls

- `agent.json` and `agent.local.json` are absent. This repository is not linked to the production bot.
- Environment files, credentials, and private production spreadsheet identifiers remain out of Git.
- No GitHub Actions, Codespaces, dependency installation, full build, Cloudflare deployment, or Botpress publish/deploy have been run.
- No Production Google Sheets reads or writes; no Messenger or Telegram messages.
- No Telegram Test Payment or staff Confirm/Reject test has been run.
- No customer-facing message has been sent.
- The development copy has strict guardrails and no copied production playbooks or HTTP request tools.

This is a partial source implementation scaffold, not a claim that the ADK bot is complete or runnable. The original Botpress agent remains the production reference.
