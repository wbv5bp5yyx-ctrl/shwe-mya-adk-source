# Shwe & Mya Botpress ADK source

This repository contains a source reconstruction of the existing Shwe & Mya Botpress Draft. It is **not yet validated as a runnable ADK project** and does not replace or modify the existing production agent.

- Original Bot: Shwe and Mya AI Assistant
- Draft revision captured: 1797527307500
- Playbooks captured: 13
- Knowledge files: none in the captured Draft
- Separate Botpress development copy: created; Google Sheets and Messenger are installed there but still require user-side setup.
- Credentials and private production spreadsheet identifiers are intentionally excluded.

## Repository contents

- `botpress-snapshot/`: non-secret configuration and complete playbook archive.
- `src/domain/`: deterministic catalog, product-row mapping, name-first search rules, customer-safe product projection, delivery, and checkout logic.
- `src/ports/productCatalog.ts`, `src/services/productSearch.ts`, and `src/services/productInquiry.ts`: read-only catalog contract, sequential name-first/category fallback, exact-SKU lookup, and customer-safe product projection.
- `src/ports/deliveryRates.ts`, `src/domain/delivery-row.ts`, and `src/services/deliveryQuote.ts`: read-only delivery contract, A:F mapper, and exactly-one-read quote orchestration.
- `src/domain/order-snapshot.ts` and `src/domain/invoice.ts`: immutable Orders column T snapshot validation and invoice text derived only from that snapshot.
- `src/ports/orderStore.ts`, `src/services/pendingOrder.ts`, and `src/ports/handover.ts`: guarded adapter contracts for pending-order append and one minimal handover notification attempt.
- `src/domain/payment-lifecycle.ts` and `src/domain/order-lifecycle.ts`: proof-pending state, staff-only verification, and staff-assigned Order ID rules.
- `agent.config.ts`: ADK v2 agent identity.
- `src/conversations/customer.ts`: conservative customer-facing conversation entry point. It has no connected catalog, order, payment, or notification tools yet.
- `docs/RECONSTRUCTION-STATUS.md`: implementation status and remaining verification gates.
- `docs/INTEGRATION-PLAN.md`: development-only Botpress setup and safety requirements.

## Safety and cost controls

- The development copy has no copied production playbooks or HTTP request tools. Its instructions and handover rules are development-only.
- No Production Google Sheets reads or writes; no Messenger or Telegram messages.
- No GitHub Actions, Codespaces, package installation, build, tests, Cloudflare deployment, or Botpress deployment have been run.
- `agent.json` is intentionally absent so this repository is not linked to the existing production bot. Local `agent.local.json` and credentials are ignored.
- Do not publish or change the existing production agent from this repository without separate approval.
- The Botpress Free workspace bot quota now reports 3/3 used; do not create another bot without first freeing a slot or confirming a plan change.

## Known implementation gaps

- Pin exact ADK runtime and TypeScript versions and generate a lockfile in an approved development environment.
- Link this repository to the separate development copy using the ADK CLI / Dev Console.
- Complete Google Sheets setup with a test spreadsheet and Messenger setup with a test Facebook Page.
- Implement and verify read-only Google Sheets catalog and delivery-rate adapters.
- Implement staff handover, order creation, payment-proof storage, staff verification, and Telegram notification adapters.
- Add deterministic unit/evaluation tests and validate against a development bot only.

## Official references

- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/
