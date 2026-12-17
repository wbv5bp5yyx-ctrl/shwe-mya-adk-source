# Integration plan and blockers

## Current Studio Draft evidence

Read-only inspection of the existing Botpress Draft (revision 1797527307500) showed these Google Sheets integration actions enabled:

- `gsheets.findRows`
- `gsheets.getValues`
- `gsheets.findRow`
- `gsheets.getRow`

Each returned `liveStatus: connected` and `requiresSetup: true`. No action was executed and no spreadsheet data was read.

## Why the source adapter is not wired yet

The Botpress MCP tool detail responses exposed tool metadata but not the complete action input/output schemas. ADK v2 manages integrations separately for each bot in Botpress Cloud. A Studio Draft integration does not prove that a separate ADK development bot has the same dependencies or authorization.

Official references:
- ADK v2 managing dependencies: https://botpress.com/docs/adk/setup/integrations/
- Google Sheets integration setup: https://botpress.com/docs/integrations/integration-guides/gsheets/
- ADK v2 action calling: https://botpress.com/docs/adk-v2/external/actions/

## Safe next implementation sequence

1. Create or designate a development-only Botpress bot. Do not link this repository to the production bot.
2. Add Google Sheets and Messenger integrations to the development bot only.
3. Configure a test spreadsheet or explicitly approved read-only access. Keep credentials in Botpress Cloud, never Git.
4. Inspect the generated ADK action names and schemas.
5. Implement the `ProductCatalogReader` and `DeliveryRateReader` adapters using read-only actions first.
6. Validate name partial match, category fallback only after a true zero-row result, exact SKU lookup, row mapping, currency, stock, promotion, expiry, and delivery calculations.
7. Only after those pass, implement order writes, proof storage, staff verification, and Telegram notifications.

## Not authorized or not done

- No new Botpress bot created.
- No integration installed or configured.
- No Production Sheet read or write.
- No Messenger or Telegram message.
- No publish, build, deploy, GitHub Actions, or Codespaces.
