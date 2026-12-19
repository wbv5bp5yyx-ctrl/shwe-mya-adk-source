import { parseOrderSnapshot } from './order-snapshot'

export type InvoiceResult =
  | { status: 'ready'; text: string }
  | { status: 'staff_check'; reason: string }

/**
 * Invoice content is derived only from the immutable Orders!T snapshot.
 * The human-facing Order ID is assigned by staff; no ID is generated here.
 */
export function buildInvoice(input: { orderId: string; snapshotJson: string }): InvoiceResult {
  const orderId = input.orderId.trim()
  if (!orderId) return { status: 'staff_check', reason: 'staff_order_id_missing' }
  const snapshot = parseOrderSnapshot(input.snapshotJson)
  if (!snapshot) return { status: 'staff_check', reason: 'order_snapshot_missing_or_invalid' }

  const lines = snapshot.lines.map(line =>
    `${line.productName} (${line.sku}) x${line.quantity} | ${line.unitPrice} ${line.currency} each | ${line.quantity * line.unitPrice} ${line.currency}`,
  )
  const currency = snapshot.currency
  const text = [
    'SHWE & MYA',
    `Order ID: ${orderId}`,
    `Order date: ${snapshot.capturedAt}`,
    '',
    ...lines,
    '',
    `Goods subtotal: ${snapshot.goodsSubtotal} ${currency}`,
    `Delivery: ${snapshot.deliveryFee} ${currency}`,
    `Total: ${snapshot.total} ${currency}`,
    '',
    'Payment status: Pending staff verification',
  ].join('\n')
  return { status: 'ready', text }
}
