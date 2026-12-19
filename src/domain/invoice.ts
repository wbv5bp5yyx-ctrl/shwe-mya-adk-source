import type { PaymentRecord } from './payment-lifecycle'
import { parseOrderSnapshot } from './order-snapshot'

export type InvoiceResult =
  | { status: 'ready'; text: string }
  | { status: 'staff_check'; reason: string }

/**
 * Invoice content is derived only from the immutable Orders!T snapshot and
 * is available only after a verified staff-paid payment record.
 */
export function buildInvoice(input: {
  orderId: string
  snapshotJson: string
  payment: PaymentRecord
}): InvoiceResult {
  const orderId = input.orderId.trim()
  if (!orderId) return { status: 'staff_check', reason: 'staff_order_id_missing' }
  const snapshot = parseOrderSnapshot(input.snapshotJson)
  if (!snapshot) return { status: 'staff_check', reason: 'order_snapshot_missing_or_invalid' }
  const payment = input.payment
  if (payment.status !== 'paid' || payment.orderId !== orderId ||
      !payment.verifiedBy?.trim() || !payment.verifiedAt?.trim() ||
      !Number.isFinite(payment.amount) || payment.amount <= 0 ||
      payment.currency !== snapshot.currency ||
      Math.abs(payment.amount - snapshot.total) > 0.000001) {
    return { status: 'staff_check', reason: 'payment_not_staff_verified_or_amount_mismatch' }
  }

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
    `Payment: Paid (verified by staff ${payment.verifiedBy} at ${payment.verifiedAt})`,
  ].join('\n')
  return { status: 'ready', text }
}
