# Reconstruction status

## Verified from the captured Botpress Draft

- Agent identity and communication greeting were read.
- Draft revision: 1797527307500.
- All 13 playbook specifications were read and archived.
- Current tool inventory was read, including Google Sheets actions.
- Knowledge file inventory reports zero files.
- Google Sheets actions appear enabled in metadata, but setup remains flagged and actual runtime execution has not been proven.

## Added to GitHub

- Full playbook archive and non-secret agent configuration snapshot.
- Deterministic domain modules for catalog rules, A:M row mapping, name-first search resolution, exact-SKU lookup, customer-safe product projection, delivery quotes, and basket/payment rules.
- Read-only product catalog port contract and search orchestration (name partial match first; category fallback only after a successful zero-row name result; exact SKU lookup for checkout).
- Initial ADK v2 scaffold: `package.json`, `tsconfig.json`, `.gitignore`, and `agent.config.ts`.
- Conservative generic conversation entry point at `src/conversations/customer.ts`.

## Not yet implemented or verified

- TypeScript typecheck and ADK build. No dependencies have been installed.
- Exact pinned ADK runtime/toolchain versions and lockfile.
- Confirmed Messenger channel identifier and development integration.
- Google Sheets read-only runtime adapter and complete product search semantics (name partial match first, category fallback only on a true zero-row result, SKU exact match).
- Order creation, invoice generation, proof upload/retention, staff verification, Telegram notification, and human handover adapters.
- Automated tests/evals and development-bot validation.

## Explicitly not done

- No Botpress Draft edits or publish.
- No Production Google Sheets reads or writes.
- No Telegram or Messenger messages.
- No GitHub Actions, Codespaces, package install, build, tests, Cloudflare deployment, or Botpress deployment.

## Safety decisions

- `agent.json` is intentionally absent. Do not link this repository to the existing production bot.
- `agent.local.json`, environment files, credentials, and private production spreadsheet identifiers must remain out of Git.
- The generic conversation channel matcher is temporary. Replace it with the confirmed Messenger channel identifier before testing on a development bot.
- All customer transactions must fail closed when catalog, route, payment, or notification tools are missing, ambiguous, or unavailable.

This repository is a partial implementation scaffold, not a claim that the ADK bot is complete or runnable. The original Botpress agent remains the production reference.
