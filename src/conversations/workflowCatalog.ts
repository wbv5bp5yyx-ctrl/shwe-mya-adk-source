import agent from '../../botpress-snapshot/agent-instructions.json'
import faqs from '../../botpress-snapshot/faqs.json'
import product from '../../botpress-snapshot/playbooks/01-product-inquiry.json'
import delivery from '../../botpress-snapshot/playbooks/02-delivery-inquiry.json'
import checkout from '../../botpress-snapshot/playbooks/03-order-checkout.json'
import payment from '../../botpress-snapshot/playbooks/04-payment-proof.json'
import preorder from '../../botpress-snapshot/playbooks/05-preorder-special-requests.json'
import handover from '../../botpress-snapshot/playbooks/06-human-handover.json'
import faq from '../../botpress-snapshot/playbooks/07-business-faq.json'
import orderStatus from '../../botpress-snapshot/playbooks/08-order-status.json'
import cancellation from '../../botpress-snapshot/playbooks/09-cancellation-refund.json'
import recommendation from '../../botpress-snapshot/playbooks/10-product-recommendation.json'
import language from '../../botpress-snapshot/playbooks/11-language-handling.json'
import recovery from '../../botpress-snapshot/playbooks/12-system-recovery.json'
import admin from '../../botpress-snapshot/playbooks/00-admin-readonly-diagnostics.json'
import { adkPlaybookOverrides } from './adkPlaybookOverrides'

type Playbook = {
  id: string
  title: string
  trigger: { description: string; useWhen?: string[]; doNotUseWhen?: string[] }
  body: { type: string; text: string }
}

const playbooks: Playbook[] = [
  admin, product, delivery, checkout, payment, preorder, handover,
  faq, orderStatus, cancellation, recommendation, language, recovery,
] as Playbook[]

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

const customerPlaybooks = playbooks.filter(playbook => playbook.id !== '01MA1WY38D6BTABXTPHA17YN96')

export const productionPlaybookIndex = customerPlaybooks.map((playbook) => [
  `- ${playbook.id}: ${playbook.title}`,
  `  Trigger: ${playbook.trigger.description}`,
  ...(playbook.trigger.useWhen ?? []).map((item) => `  Use when: ${item}`),
  ...(playbook.trigger.doNotUseWhen ?? []).map((item) => `  Do not use when: ${item}`),
].join('\n')).join('\n')

export function getProductionPlaybook(playbookId: string): {
  id: string; title: string; trigger: Playbook['trigger']; instructions: string
} | null {
  const playbook = customerPlaybooks.find(item => item.id === playbookId)
  if (!playbook) return null
  const instructions = adkPlaybookOverrides[playbookId]
  if (!instructions) return null
  return {
    id: playbook.id,
    title: playbook.title,
    trigger: playbook.trigger,
    instructions,
  }
}

type AgentInstructions = {
  instructions: {
    identity: { role: string; scope: string }
    communication: { aiDisclosure: boolean; greeting: string; responseLength: string; tone: string; customTone: string }
    memory: { enabled: boolean }
    safety: { errorRecovery: string; guardrails: string }
  }
}

const productionAgent = agent as AgentInstructions
export const productionGreeting = productionAgent.instructions.communication.greeting

export const productionAgentInstructions = [
  productionAgent.instructions.identity.role && `Role: ${productionAgent.instructions.identity.role}`,
  productionAgent.instructions.identity.scope && `Scope: ${productionAgent.instructions.identity.scope}`,
  `AI disclosure required: ${productionAgent.instructions.communication.aiDisclosure}`,
  `Greeting: ${productionAgent.instructions.communication.greeting}`,
  `Tone: ${productionAgent.instructions.communication.tone}`,
  `Response length: ${productionAgent.instructions.communication.responseLength}`,
  productionAgent.instructions.communication.customTone,
  `Persistent memory enabled: ${productionAgent.instructions.memory.enabled}. Do not create cross-conversation personal memory.`,
  productionAgent.instructions.safety.errorRecovery,
  productionAgent.instructions.safety.guardrails,
].filter(Boolean).join('\n\n')

export const productionFaqInstructions = (faqs as Array<{ question: string; answer: string }>).map(
  faq => `## ${faq.question}\n${faq.answer}`,
).join('\n\n')
