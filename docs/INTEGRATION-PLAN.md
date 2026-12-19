# Integration plan and blockers

## Development Bot state

A separate Botpress development copy exists and is named **Shwe & Mya Development Assistant**.

Verified on 2026-12-19:
- Google Sheets integration is installed and reports `liveStatus: connected`.
- Read actions `getSelectedSpreadsheets`, `getAllSheetsInSpreadsheet`, `getValues`, and `findRows` are enabled and pass readiness checks.
- Those checks were not executions; no actual spreadsheet data read has yet been verified in this workflow.
- Messenger and Telegram channels remain configured-but-disabled. Their published channel definitions are missing.
- Messenger integration actions being ready does not mean Messenger can receive or send customer messages.
- Telegram action inventory currently exposes typing indicators only, not a send-message action.

## Safe implementation sequence

1. Inspect the exact spreadsheet selected in the Development Bot using a read-only action. Confirm that it is an approved development/test spreadsheet before reading row data. Do not select or read the Production spreadsheet as a substitute.
2. Inspect the Products tab and A:M shape and Delivery Rate tab A:F shape using read-only actions only.
3. Confirm the integration action input/output schemas and the supported ADK runtime invocation mechanism. The MCP metadata currently exposes action names and readiness, but not the JSON input/output schema or an execution tool. Do not invent either.
4. Implement the concrete read-only `ProductCatalogReader` and `DeliveryRateReader` adapters once the runtime invocation contract is established.
5. Validate exact SKU, Product Name partial search, Category fallback only after a successful zero-row name result, row mapping, currency, stock, promotion, expiry, and delivery calculations with controlled test data.
6. Implement Orders A:T append adapter with idempotency, leaving Order ID, Customer ID, and Telegram/User ID blank for staff. Preserve the immutable snapshot in T.
7. Implement Payments persistence and staff-only verification. A screenshot alone is never Paid; do not run Test Payment or staff Confirm/Reject tests.
8. Implement PDF invoice generation from the immutable Orders column T snapshot only, gated by a matching staff-verified PaymentRecord.
9. Implement secure Drive image URL handling and Messenger media sending. Do not make the client's Drive folder public without explicit client approval. Use an authorized test Page/account for E2E.
10. Implement Telegram staff notification through an approved sender route. Test only a harmless staff-group notification; payload for handover remains exactly `{"event":"human_handover"}`, one attempt, no customer data, no retry.
11. Pin compatible ADK/TypeScript versions, establish an approved Node.js 22+ environment, install dependencies, run typecheck/build/unit tests, and then isolated E2E tests. Do not use GitHub Actions or Codespaces without explicit approval.

## ADK source linkage

The repository currently has no `agent.json` or `agent.local.json`. It has not been linked using `adk dev`. Botpress ADK v2 requires Node.js 22+ and a supported package manager; the CLI or Dev Console must establish the development target and local project link.

Official references:
- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/

## Cost and production boundaries

- No GitHub Actions, Codespaces, dependency installation, build, tests, Cloudflare deployment, or Botpress publish/deploy have been run.
- No Production Sheet read or write.
- No Messenger or Telegram message.
- No Telegram Test Payment or staff Confirm/Reject test.
- The existing production agent remains untouched.
- Do not create another Botpress bot while the Free quota is full.
