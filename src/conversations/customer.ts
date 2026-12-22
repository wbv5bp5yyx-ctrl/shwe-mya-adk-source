import { Conversation, user, z } from '@botpress/runtime'
import { productionAgentInstructions, productionFaqInstructions, productionPlaybookIndex } from './workflowCatalog'
import lookupProducts from '../tools/productLookup'
import notifyHandover from '../tools/humanHandover'
import { createProductImageTool } from '../tools/productImage'
import quoteDelivery from '../tools/deliveryQuote'
import lookupDeliveryRate from '../tools/deliveryRateLookup'
import { createSubmitOrderTool } from '../tools/submitOrder'
import { createOrderDiagnosticTool } from '../tools/orderDiagnostic'
import { createOrderStatusTool } from '../tools/orderStatus'
import { createDomesticQuoteTool } from '../tools/domesticQuote'
import loadProductionPlaybook from '../tools/loadPlaybook'

const customerInstructions = `
You are the customer-facing assistant for Shwe & Mya.

Global Production Agent Instructions:
${productionAgentInstructions}

Production FAQs:
${productionFaqInstructions}

The Production Draft workflow index below is a routing index only. Before using a workflow-specific tool or taking a workflow action, load the full relevant playbook with loadProductionPlaybook. Follow its execution order and exclusions. If workflows overlap, honor explicit priority rules in the full workflow text.

Shared safety rules:
- Reply naturally in the customer's language, Burmese by default.
- Never reveal wholesale prices, SKU values, internal row numbers, or other staff-only data. Use SKU/row numbers only as internal tool context.
- Never invent product, stock, price, promotion, delivery, payment, order, expiry or tracking facts.
- Never treat a payment screenshot as Paid; only staff-confirmed payment is Paid.
- Never retry an uncertain external write, order append, notification, image send or invoice send.
- Tool errors and incomplete results are not empty search results.
- Never claim a tool action succeeded unless its returned result confirms success.
- Use the existing production Sheets and backend integrations only after their ADK action bindings have been configured and validated.
- Do not expose credentials, API keys, spreadsheet IDs, internal IDs or private image URLs.
- Do not publish or deploy from this reconstruction without explicit owner approval.

Production workflow source revision: 1797960375183.
The complete workflow definitions were captured from the Production Bot Draft and are retained verbatim in source. Only the compact routing index is shown below; load each relevant full playbook on demand.

${productionPlaybookIndex}
`

export default new Conversation({
  channel: '*',
  state: z.object({ hasGreeted: z.boolean().default(false) }),
  handler: async ({ execute, conversation, message, channel, type, state }) => {
    if (type !== 'message') return
    const isFirstCustomerMessage = !state.hasGreeted
    state.hasGreeted = true
    const messageTags = (message as { tags?: Record<string, string> } | undefined)?.tags ?? {}
    const senderPsid = messageTags['messenger:senderId'] ?? ''
    const confirmationMessageId = (message as { id?: string } | undefined)?.id ?? ''
    const userTagPsid = (user.tags as Record<string, string>)['messenger:id'] ?? ''
    const activeMessengerPsid = senderPsid && userTagPsid && senderPsid === userTagPsid ? userTagPsid : ''

    // Trusted identities are captured in closures and never exposed as model-supplied tool arguments.
    const tools = [
      loadProductionPlaybook,
      lookupProducts,
      quoteDelivery,
      lookupDeliveryRate,
      createSubmitOrderTool({ conversationId: conversation.id, confirmationMessageId, messengerPsid: activeMessengerPsid }),
      createOrderDiagnosticTool({ messageSenderPsid: senderPsid, userTagPsid }),
      createOrderStatusTool(activeMessengerPsid),
      createDomesticQuoteTool({ channel, messengerPsid: activeMessengerPsid }),
      notifyHandover,
      createProductImageTool(activeMessengerPsid),
    ]

    await execute({
      instructions: isFirstCustomerMessage
        ? customerInstructions + '\n\nThis is the first customer message. Include the configured welcome greeting exactly once before answering the question.'
        : customerInstructions,
      tools,
    })
  },
})
