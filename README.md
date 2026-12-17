# Shwe & Mya Botpress ADK source

This repository contains a source reconstruction of the existing Shwe & Mya Botpress Draft. It is **not yet validated as a runnable ADK project** and does not replace or modify the existing production agent.

- Bot: Shwe and Mya AI Assistant
- Draft revision captured: 1797527307500
- Playbooks captured: 13
- Knowledge files: none in the captured Draft
- Google Sheets: enabled in Draft metadata, but runtime execution and setup remain unverified.
- Credentials and private production spreadsheet identifiers are intentionally excluded.

## Repository contents

- `botpress-snapshot/`: non-secret configuration and complete playbook archive.
- `src/domain/`: deterministic catalog, product-row mapping, name-first search rules, customer-safe product projection, delivery, and checkout logic.
- `src/ports/productCatalog.ts` and `src/services/productSearch.ts`: read-only catalog adapter contract and name-first / exact-SKU orchestration.
- `src/ports/deliveryRates.ts` and `src/domain/delivery-row.ts`: read-only delivery-rate contract and A:F row mapper.
- `src/domain/payment-lifecycle.ts` and `src/domain/order-lifecycle.ts`: proof-pending state, staff-only verification, and staff-assigned Order ID rules.
- `agent.config.ts`: ADK v2 agent identity.
- `src/conversations/customer.ts`: conservative customer-facing conversation entry point. It has no connected catalog, order, payment, or notification tools yet.
- `docs/RECONSTRUCTION-STATUS.md`: implementation status and remaining verification gates.

## Safety and cost controls

- No GitHub Actions, Codespaces, package installation, build, tests, Cloudflare deployment, or Botpress deployment have been run.
- Do not run `adk dev`, `adk build`, or `adk deploy` until a development-only Botpress bot and safe credentials are prepared.
- `agent.json` is intentionally absent so this repository is not linked to the existing production bot. Local `agent.local.json` and credentials are ignored.
- Do not publish or change the existing production agent from this repository without separate approval.

## Known implementation gaps

- Pin exact ADK runtime and TypeScript versions and generate a lockfile in an approved development environment.
- Confirm the actual Messenger channel identifier and add the correct development integration.
- Implement and verify read-only Google Sheets catalog and delivery-rate adapters.
- Implement staff handover, order creation, payment-proof storage, staff verification, and Telegram notification adapters.
- Add deterministic unit/evaluation tests and validate against a development bot only.

## Official references

- https://botpress.com/docs/adk/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://botpress.com/docs/adk/conversations/setup/
