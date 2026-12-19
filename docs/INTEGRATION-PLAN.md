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

1. Link this repository to the existing Development Bot through the ADK Dev Console/CLI. This should generate the local development dependency metadata and exact integration action types; do not create another bot.
2. Confirm the selected spreadsheet is the intended approved source. The user's existing Production Sheet is the business source of truth, but do not read it from the Development Bot until its selection and explicit read scope are confirmed.
3. Inspect the exact Google Sheets action input/output types generated for `getValues`. Botpress ADK exposes installed integration actions through its `actions` API, but the current repository has no generated dependency types. Do not guess the integration namespace or function signature.
4. Bind the `GoogleSheetsReadClient` in `src/adapters/googleSheetsReaders.ts` to the verified action. The adapter itself is implemented and accepts only a read function; it has no write capability.
5. Run the adapter smoke tests and full-repository typecheck/build in the linked ADK environment. Then execute read-only Products A:M and Delivery Rate A:F checks against the confirmed spreadsheet.
6. Validate exact SKU, Product Name partial search, Category fallback only after a successful zero-row name result, row mapping, currency, stock, promotion, expiry, and delivery calculations.
7. Implement Orders A:T append adapter with idempotency in an approved test environment, leaving Order ID, Customer ID, and Telegram/User ID blank for staff. Preserve the immutable snapshot in T.
8. Implement Payments persistence and staff-only verification. A screenshot alone is never Paid; do not run Test Payment or staff Confirm/Reject tests.
9. Implement PDF invoice generation from the immutable Orders column T snapshot only, gated by a matching staff-verified PaymentRecord.
10. Implement secure Drive image URL handling and Messenger media sending. Do not make the client's Drive folder public without explicit client approval. Use an authorized test Page/account for E2E.
11. Implement Telegram staff notification through an approved sender route. Test only a harmless staff-group notification; payload for handover remains exactly `{"event":"human_handover"}`, one attempt, no customer data, no retry.

## ADK source linkage

The repository currently has no `agent.json` or `agent.local.json`. It has not been linked using `adk dev`. Botpress ADK v2 requires Node.js 22+ and a supported package manager; the CLI or Dev Console must establish the development target and local project link.

Official references:
- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/

## Cost and production boundaries

- No GitHub Actions, Codespaces, dependency installation, full build, Cloudflare deployment, or Botpress publish/deploy have been run.
- No Production Sheet read or write.
- No Messenger or Telegram message.
- No Telegram Test Payment or staff Confirm/Reject test.
- The existing production agent remains untouched.
- Do not create another Botpress bot while the Free quota is full.
