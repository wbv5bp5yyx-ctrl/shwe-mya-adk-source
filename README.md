# Shwe & Mya Botpress ADK source

This repository contains a source reconstruction of the Shwe & Mya Botpress Draft. It is **not yet validated as a runnable ADK project** and does not replace or modify the existing production agent.

- Original Bot: Shwe and Mya AI Assistant
- Development Bot: Shwe & Mya Development Assistant
- Development Bot Google Sheets integration: installed, `liveStatus: connected`; read actions are enabled and readiness checks passed on 2026-12-19.
- Important: readiness does not prove a spreadsheet was read. No actual spreadsheet data read has yet been executed by this ADK source or verified through a runtime adapter.
- Credentials and private production spreadsheet identifiers are intentionally excluded.

## Repository contents

- `botpress-snapshot/`: non-secret configuration and complete playbook archive.
- `src/domain/`: deterministic catalog, product-row mapping, name-first search rules, customer-safe product projection, delivery, checkout, order snapshot, and invoice text logic.
- `src/ports/`: interfaces for catalog, delivery, orders, and human handover; these are contracts, not concrete external adapters.
- `src/services/`: orchestration that depends on those ports.
- `agent.config.ts`: ADK v2 agent identity.
- `src/conversations/customer.ts`: conservative customer-facing conversation entry point.
- `docs/RECONSTRUCTION-STATUS.md`: implementation status and verification gates.
- `docs/INTEGRATION-PLAN.md`: development-only integration plan and safety requirements.

## Safety and cost controls

- The development copy has no copied production playbooks or HTTP request tools. Its instructions and handover rules are development-only.
- No Production Google Sheets reads or writes; no Messenger or Telegram messages.
- No GitHub Actions, Codespaces, package installation, build, tests, Cloudflare deployment, or Botpress deployment have been run.
- `agent.json` is intentionally absent so this repository is not linked to the existing production bot. Local `agent.local.json` and credentials are ignored.
- Do not publish or change the existing production agent from this repository without separate approval.
- The Botpress Free workspace bot quota previously reported 3/3 used; do not create another bot without first checking current quota.

## Known implementation gaps

- Implement concrete runtime adapters for Google Sheets Products A:M and Delivery Rate A:F. The Development Bot integration is connected and read actions are ready, but no action execution schema or runtime invocation path has yet been verified from the ADK source.
- Implement concrete Orders and Payments persistence adapters with idempotency and staff-only payment verification.
- Implement secure Drive image resolution and Messenger media delivery.
- Implement PDF invoice generation and delivery, gated by a staff-verified payment and immutable Orders column T snapshot.
- Implement a concrete Telegram staff notifier; only harmless staff-group notification testing is in scope.
- Pin compatible ADK/TypeScript versions, generate a lockfile in an approved environment, and run typecheck/build/unit tests.
- Complete isolated development-bot E2E tests. Do not use production resources for development tests.

## Official references

- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/
