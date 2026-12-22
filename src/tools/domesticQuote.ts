import { Autonomous, configuration, secrets, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsTransactionClient } from '../adapters/botpressGoogleSheetsTransactions'
import { parseOrderSnapshot } from '../domain/order-snapshot'

const allowedPackingTypes = new Set([
  '60 Size', '80 Size', '100 Size', '120 Size', '140 Size', '160 Size', '170 Size',
  'Letter Pack Light', 'Letter Pack Plus',
])

function numericCell(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim())
  return Number.isFinite(parsed) ? parsed : null
}

export default new Autonomous.Tool({
  name: 'continueDomesticOrderAfterPacking',
  description: 'After the customer says ဆက်လုပ်ပါ/Continue, find exactly one Pending domestic order by the current Messenger PSID, verify its staff-selected packing and totals, then call the idempotent Worker order-total sender once. Never use latest-row lookup, never retry, and never expose weight.',
  input: z.object({
    channel: z.string().describe('Current conversation channel. Must be Messenger.'),
    messengerPsid: z.string().describe('Exact numeric @conversation.messenger_userId from the current Messenger conversation.'),
  }),
  output: z.object({
    status: z.enum(['sent', 'already_sent', 'not_ready', 'staff_check', 'unknown']),
    orderId: z.string().optional(),
    reason: z.string().optional(),
  }),
  handler: async ({ channel, messengerPsid }) => {
    const psid = messengerPsid.trim()
    if (!/messenger/i.test(channel) || !/^\\d{5,30}$/.test(psid)) {
      return { status: 'staff_check' as const, reason: 'messenger_channel_or_psid_unavailable' }
    }
    const client = createBotpressGoogleSheetsTransactionClient()
    let rows
    try {
      // Exactly one Orders lookup by the trusted Messenger PSID.
      rows = await client.findRows({
        spreadsheetId: configuration.productSpreadsheetId,
        sheetName: 'Orders',
        column: 'R',
        value: psid,
      })
    } catch {
      return { status: 'staff_check' as const, reason: 'orders_psid_lookup_unavailable' }
    }
    if (!Array.isArray(rows)) return { status: 'staff_check' as const, reason: 'orders_psid_lookup_invalid' }

    const valid = []
    for (const match of rows) {
      const row = match.values
      if (!Array.isArray(row) || row.length < 20 || String(row[17] ?? '').trim() !== psid ||
          String(row[10] ?? '').trim() !== 'Pending') continue
      const orderId = String(row[0] ?? '').trim()
      if (!orderId) continue
      const snapshot = parseOrderSnapshot(String(row[19] ?? ''))
      if (!snapshot || snapshot.version !== 2 || snapshot.deliveryMode !== 'JP_DOMESTIC_SIZE' ||
          !allowedPackingTypes.has(snapshot.packingType)) continue
      const subtotal = numericCell(row[6])
      const deliveryFee = numericCell(row[7])
      const total = numericCell(row[8])
      if (subtotal === null || deliveryFee === null || total === null ||
          subtotal !== snapshot.goodsSubtotal || deliveryFee !== snapshot.deliveryFee ||
          total !== snapshot.total || total !== subtotal + deliveryFee ||
          !['Ks', '¥'].includes(snapshot.currency)) continue
      valid.push({ orderId })
    }
    if (valid.length === 0) return { status: 'not_ready' as const }
    if (valid.length !== 1) return { status: 'staff_check' as const, reason: 'multiple_domestic_orders_match_psid' }

    const secret = secrets.APPS_SCRIPT_WEBHOOK_SECRET
    if (!secret) return { status: 'staff_check' as const, reason: 'order_quote_secret_not_configured' }
    try {
      const response = await fetch(new URL('/send-order-total', configuration.invoiceWorkerBaseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-API-Key': secret },
        body: JSON.stringify({ orderId: valid[0].orderId }),
        signal: AbortSignal.timeout(30000),
      })
      const body = await response.json().catch(() => null) as {
        success?: boolean
        status?: string
        orderId?: string
        error?: string
        metaMessageId?: string
      } | null
      if (response.ok && body?.success === true && body.orderId === valid[0].orderId) {
        return {
          status: body.status === 'already_sent' ? 'already_sent' as const : 'sent' as const,
          orderId: valid[0].orderId,
        }
      }
      return { status: 'staff_check' as const, reason: body?.error || `order_quote_http_${response.status}` }
    } catch {
      // The Worker may have sent the Messenger message before the connection timed out.
      return { status: 'unknown' as const, orderId: valid[0].orderId, reason: 'send_outcome_unknown_do_not_retry' }
    }
  },
})
