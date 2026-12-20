# Deterministic Messenger Product-Image Handler — Implementation Plan

**Status:** Design / blocked before implementation  
**Date:** 2026-12-20  
**Scope:** Resolve the live Messenger product-image failure without changing the current production bot until migration parity and development validation are complete.

## 1. Verified evidence

- The production Botpress agent is currently the Studio/Playbook-based agent. Its published revision is `1797741190095`.
- The live trace for the product-image request showed Product Inquiry and the correct product row, but no `send_product_image` HTTP tool call. This points to the model not invoking the tool, rather than a confirmed Worker rejection.
- The existing Cloudflare Worker remains the protected image-delivery boundary. Its sender path validates signed Page activity, the 24-hour messaging window, `pages_messaging` permission, and duplicate delivery markers. Keep these checks; do not bypass them.
- The GitHub repository is a partial ADK v2 reconstruction, not a runnable or production-linked replacement. It currently has no `agent.json`, no lockfile, no completed Google Sheets adapters, and no complete implementation of the 13 production playbooks.
- An existing Botpress development copy is already present: **Shwe & Mya Development Assistant** (`21932bcb-7f8b-4731-bc72-358e1c3d9e0a`). Its current read-only channel inventory reports Messenger as `configured_but_disabled` (draft intent enabled; published definition unavailable). This does not prove that a test Facebook Page is connected or that the channel is ready to receive test messages. Do not enable it until the test Page connection is confirmed.
- The development copy's tool inventory includes Google Sheets and Messenger integration actions. Tool presence alone does not prove that OAuth, spreadsheet selection, or Page configuration is complete.
- The workspace bot quota was previously recorded as full. Do not create another bot.

## 2. ADK capability confirmed from official documentation

ADK v2 supports a deterministic `Conversation` handler that runs when a message arrives on its matching channel. The handler receives the message and conversation context and can send messages directly with `conversation.send()`.

ADK v2 also supports reusable `Action` primitives. Actions can be called directly from conversation code using `actions.<actionName>(...)`; unlike Tools, they do not depend on the language model deciding to invoke them. Tools are only called by the model during `execute()`.

Relevant official documentation:
- Conversation handlers: https://docs.botpress.com/adk-v2/conversations/setup/
- Direct message sending: https://docs.botpress.com/adk-v2/conversations/messages/
- Reusable actions: https://docs.botpress.com/adk-v2/external/actions/
- Messenger sender/recipient event tags: https://docs.botpress.com/integrations/integration-guides/messenger/
- ADK project linking and dev/prod targets: https://docs.botpress.com/adk-v2/setup/project-setup/
- ADK deployment command: https://docs.botpress.com/adk-v2/cli/cli-reference/

## 3. Proposed implementation

1. **Link only to the existing bots.** Link this repository to the current production bot and explicitly associate the already-existing development bot. Use the ADK project's dev target for all development. Do not provision another bot.
2. **Keep the development copy isolated.** Configure its Messenger integration with a test Facebook Page and its Google Sheets integration with a test copy of the product and delivery spreadsheets. Do not copy production credentials or connect the real customer-facing Page to development.
3. **Create a Messenger-specific Conversation handler.** It should receive each inbound Messenger message and retain the existing AI conversation for ordinary responses. The handler must use the exact Messenger sender ID from the trusted inbound message metadata. The Messenger integration documents the sender tag as `messenger:senderId`; the precise ADK message-tag access path must be confirmed from a redacted development trace before use.
4. **Create a direct-call image Action.** The handler calls this Action itself only after a unique product/SKU has been resolved. Do not expose it to the LLM as a Tool for the critical send path. The Action calls the existing Worker with the exact selected SKU and verified current sender PSID.
5. **Preserve the product-selection rules.**
   - A broad category question alone does not send an image.
   - If several variants match, ask the customer to choose and do not send an image yet.
   - After a follow-up resolves the selected variant and quantity, use that selected SKU.
   - For a uniquely identified product, send product name, weight, retail price/currency, and the matching image in the same interaction.
   - Never display a Drive URL or ask the customer to provide a PSID.
6. **Keep fail-closed security.** If the sender tag is missing, malformed, or not from the active Messenger message, do not call the Worker. Never substitute conversation ID, Botpress user ID, Telegram ID, customer-supplied values, or guessed identifiers. Do not claim delivery without the Worker confirming `success=true` and `status="sent"` (or its documented already-sent result). Do not automatically retry uncertain sends.
7. **Manage the Worker credential separately.** The current Worker secret is write-only and cannot be read back. Before an ADK Action can call the Worker, establish a new secret value through an approved rotation/configuration process and store it only in the ADK secret store and Cloudflare secret store. Never put it in Git, chat, logs, or Notion.
8. **Validate in development only.** Confirm the Messenger channel identifier, message tag shape, image message support, duplicate behavior, and exact product text/image sequence using the test Page and test spreadsheet. Add automated tests for broad category, unique product, ambiguous variants, resolved variant, missing sender metadata, invalid SKU, and Worker failure.
9. **Plan production migration only after parity.** The current repository does not yet implement all production playbooks, tools, data adapters, payment/order workflows, or integrations. Deploying this partial source to production could replace the existing agent with an incomplete assistant. Do not run `adk deploy` until the full required behavior and integration configuration have been reconstructed and validated, and the production change is separately confirmed.

## 4. Explicit non-actions

Until the development validation gates pass and production deployment is separately approved:
- Do not publish or deploy ADK code to production.
- Do not edit the production Playbooks, HTTP tools, channel configuration, or Google Sheets.
- Do not send real customer or staff messages.
- Do not connect the real Messenger Page or production spreadsheet to the development bot.
- Do not rotate or reveal secrets.
- Do not create another Botpress bot.

## 5. Immediate blockers / next steps

- Confirm the existing development bot can be configured with a **test** Facebook Page and a **test** spreadsheet. Its Messenger channel currently reports `configured_but_disabled`; no enablement or live test was performed.
- Establish a phone-accessible, supported ADK CLI/Dev Console workflow for this repository. The current repository has not been linked or built, and the existing user workflow is iPhone-first.
- Pin the ADK runtime and TypeScript versions and add a lockfile before typechecking or building.
- Confirm the actual Messenger channel identifier and inspect a redacted inbound message tag shape on the development bot before writing the handler.
- Implement and validate the handler and direct Action only against development resources.

**Current conclusion:** A deterministic ADK implementation is technically supported. The remaining blocker is not the absence of an event/message handler feature; it is the incomplete ADK project, development integration readiness, unverified Messenger message-tag mapping, and the risk of replacing the current production agent with a partial reconstruction.
