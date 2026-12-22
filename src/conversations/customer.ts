import { Conversation, user, z } from '@botpress/runtime'
import { productionAgentInstructions, productionFaqInstructions, productionGreeting, productionPlaybookInstructions } from './workflowCatalog'
import lookupProducts from '../tools/productLookup'
import notifyHandover from '../tools/humanHandover'
import { createProductImageTool } from '../tools/productImage'
import quoteDelivery from '../tools/deliveryQuote'
import { createSubmitOrderTool } from '../tools/submitOrder'
import { createOrderDiagnosticTool } from '../tools/orderDiagnostic'
import { createOrderStatusTool } from '../tools/orderStatus'
import { createDomesticQuoteTool } from '../tools/domesticQuote'

const customerInstructions = `
You are the customer-facing assistant for Shwe & Mya.

Global Production Agent Instructions:
${productionAgentInstructions}

Production FAQs:
${productionFaqInstructions}

The complete Production Draft workflow catalog is appended below. Treat each workflow as an executable policy specification. Select the single most relevant workflow from the trigger conditions, follow its execution order and preserve its exclusions. If workflows overlap, honor explicit priority rules in the workflow text.

Shared safety rules:
- Reply naturally in the customer's language, Burmese by default.
- Never reveal wholesale prices or staff-only data.
- Never invent product, stock, price, promotion, delivery, payment, order, expiry or tracking facts.
- Never treat a payment screenshot as Paid; only staff-confirmed payment is Paid.
- Never retry an uncertain external write, order append, notification, image send or invoice send.
- Tool errors and incomplete results are not empty search results.
- Never claim a tool action succeeded unless its returned result confirms success.
- Use the existing production Sheets and backend integrations only after their ADK action bindings have been configured and validated.
- Do not expose credentials, API keys, spreadsheet IDs, internal IDs or private image URLs.
- Do not publish or deploy from this reconstruction without explicit owner approval.

Production workflow source revision: 1797960375183.
The workflow definitions below were captured from the Production Bot Draft and are retained verbatim as the behavioral source of truth.

${productionPlaybookInstructions}
`

export default new Conversation({
  channel: '*',
  state: z.object({ hasGreeted: z.boolean().default(false) }),
  handler: async ({ execute, conversation, message, channel, type, state }) => {
    if (type !== 'message') return
    let greetingWasSent = false
    if (!state.hasGreeted) {
      state.hasGreeted = true
      try {
        await conversation.send({ type: 'text', payload: { text: productionGreeting } })
        greetingWasSent = true
      } catch {
        // Do not retry an uncertain welcome send; let the AI provide the response instead.
      }
    }
    const messageTags = (message as { tags?: Record<string, string> } | undefined)?.tags ?? {}
    const senderPsid = messageTags['messenger:senderId'] ?? ''
    const userTagPsid = user.tags['messenger:id'] ?? ''

    // Trusted identities are captured in closures and never exposed as model-supplied tool arguments.
    const tools = [
      lookupProducts,
      quoteDelivery,
      createSubmitOrderTool({ conversationId: conversation.id, messengerPsid: senderPsid }),
      createOrderDiagnosticTool({ messageSenderPsid: senderPsid, userTagPsid }),
      createOrderStatusTool(senderPsid),
      createDomesticQuoteTool({ channel, messengerPsid: senderPsid }),
      notifyHandover,
      createProductImageTool(senderPsid),
    ]

    await execute({
      instructions: greetingWasSent
        ? customerInstructions + '\\n\\nThe configured welcome greeting was already sent in this conversation. Do not repeat it.'
        : customerInstructions,
      tools,
    })
  },
})
