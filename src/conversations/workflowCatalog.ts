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

export const productionPlaybookInstructions = playbooks.map((playbook) => [
  `## ${playbook.title} [${playbook.id}]`,
  `TRIGGER: ${playbook.trigger.description}`,
  ...(playbook.trigger.useWhen ?? []).map((item) => `USE WHEN: ${item}`),
  ...(playbook.trigger.doNotUseWhen ?? []).map((item) => `DO NOT USE WHEN: ${item}`),
  decodeBasicEntities(playbook.body.text),
].join('\\n')).join('\\n\\n---\\n\\n')
