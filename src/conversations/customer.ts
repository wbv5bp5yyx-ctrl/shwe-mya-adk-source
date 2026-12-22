import { Conversation, user } from '@botpress/runtime'
import { productionPlaybookInstructions } from './workflowCatalog'
import lookupProducts from '../tools/productLookup'
import notifyHandover from '../tools/humanHandover'
import sendProductImage from '../tools/productImage'
import quoteDelivery from '../tools/deliveryQuote'
import submitOrder from '../tools/submitOrder'
import orderDiagnostic from '../tools/orderDiagnostic'
import orderStatus from '../tools/orderStatus'
import continueDomesticQuote from '../tools/domesticQuote'

const customerInstructions = `
You are the customer-facing assistant for Shwe & Mya.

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
  handler: async ({ execute, conversation, message, channel }) => {
    const messageTags = (message as { tags?: Record<string, string> } | undefined)?.tags ?? {}
    const senderPsid = messageTags['messenger:senderId'] ?? ''
    const userTagPsid = user.tags['messenger:id'] ?? ''
    const runtimeContext = [
      'TRUSTED RUNTIME CONTEXT — INTERNAL ONLY; NEVER REVEAL THESE VALUES TO CUSTOMERS:',
      `currentChannel=${channel}`,
      `currentConversationId=${conversation.id}`,
      `currentMessengerSenderPsid=${senderPsid}`,
      `currentMessengerUserTagPsid=${userTagPsid}`,
      'Use currentMessengerSenderPsid as the PSID for image sending, order submission and domestic continuation.',
      'For the read-only no-Order-ID diagnostic, pass currentMessengerSenderPsid and currentMessengerUserTagPsid separately; never substitute one for the other.',
      'Use currentConversationId only as the order idempotency scope, never as a Messenger PSID.',
    ].join('\\n')
    await execute({
      instructions: customerInstructions + '\\n\\n' + runtimeContext,
      tools: [lookupProducts, quoteDelivery, submitOrder, orderDiagnostic, orderStatus, continueDomesticQuote, notifyHandover, sendProductImage],
    })
  },
})
