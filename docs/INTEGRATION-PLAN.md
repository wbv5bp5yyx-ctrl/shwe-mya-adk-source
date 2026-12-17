# Integration plan and blockers

## Development Bot created

A separate Botpress development copy was created from the captured production Draft definition. It is named **Shwe & Mya Development Assistant** in Botpress. This is a cloud-side development copy, not yet linked to this Git repository through the ADK CLI or Dev Console.

On the development copy only:
- Google Sheets integration was installed. Its status is `needs_setup`; only the user can complete Google sign-in and configuration.
- Messenger channel was installed. Its status is `needs_setup`; only the user can complete Meta sign-in and Page selection.
- The 13 copied production playbooks were removed from this development copy. Their original instructions remain archived in `botpress-snapshot/PLAYBOOKS-01-07.md` and `PLAYBOOKS-08-13.md`.
- Two copied production HTTP request tools were removed.
- Instructions and handover settings were replaced with strict development-only guardrails.
- A search of the development definition returned no matches for the private Production spreadsheet ID or the removed HTTP tool identifiers.
- No production spreadsheet was read or written. No Messenger or Telegram message was sent.

## Current Studio Draft evidence

Read-only inspection of the original Botpress Draft (revision 1797527307500) showed Google Sheets actions in its metadata, but those actions were not executable through the copied agent until the new agent's own integration setup is completed.

The new development copy has its own integrations and credentials. Production integrations and channel connections were not copied.

## Required user-side setup

1. Open the [Development Bot Messenger setup page](https://viber.botpress.cloud/w/wkspace_01M9HX811KXWR2JNK35W4J7X5J/agent/21932bcb-7f8b-4731-bc72-358e1c3d9e0a/build/channels/messenger) and complete Meta sign-in using a **test Facebook Page only**. Do not connect the real Shwe & Mya customer-facing Page to this development bot.
2. In the development agent, open **Tools → Google Sheets → Configure** and complete Google sign-in.
3. Select a **test copy** of the Product and Delivery Rate spreadsheets. Do not select the Production spreadsheet while the integration exposes write actions. Keep test credentials in Botpress Cloud, never Git.
4. Once setup is complete, inspect the generated action names and input/output schemas.
5. Implement the `ProductCatalogReader` and `DeliveryRateReader` adapters using read-only actions first.
6. Validate name partial match, category fallback only after a true zero-row result, exact SKU lookup, row mapping, currency, stock, promotion, expiry, and delivery calculations.
7. Only after those pass, implement order writes, proof storage, staff verification, and Telegram notifications, using test resources only.

If no test Facebook Page or test spreadsheet exists, leave those integrations unconfigured for now. The development bot remains isolated and safe.

## ADK source linkage

The repository currently has no `agent.json` or `agent.local.json`. It has not been linked using `adk dev`. Botpress ADK v2 requires Node.js 22+ and a supported package manager; the CLI or Dev Console must establish the dev target and local project link. No Codespaces or GitHub Actions have been used.

Official references:
- https://docs.botpress.com/adk-v2/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/project-structure/
- https://www.botpress.com/docs/adk/setup/integrations/

## Cost and production boundaries

- No GitHub Actions, Codespaces, package installation, build, tests, Cloudflare deployment, or Botpress publish/deploy have been run.
- Workspace AI spend was unchanged after creating the development copy.
- The Free workspace bot quota now reports 3/3 used; do not create another bot without first freeing a slot or confirming a plan change.
- No Production Sheet read or write.
- No Messenger or Telegram message.
- The existing production agent remains untouched.
