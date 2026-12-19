import { buildInvoice, type InvoiceResult } from '../domain/invoice'
import type { OrderSnapshotReader } from '../ports/invoiceData'
import type { PaymentStore } from '../ports/paymentStore'

export type VerifiedInvoiceResult =
  | InvoiceResult
  | { status: 'staff_check'; reason: string }

/**
 * Trusted invoice gate: read the immutable Orders column T snapshot and the
 * matching Payments row, then require buildInvoice's staff-paid verification.
 * This produces invoice content only; a separate trusted server endpoint must
 * render/store/send the PDF.
 */
export async function buildVerifiedInvoiceFromSheets(input: {
  orderId: string
  orders: OrderSnapshotReader
  payments: PaymentStore
}): Promise<VerifiedInvoiceResult> {
  const orderId = input.orderId.trim()
  if (!orderId) return { status: 'staff_check', reason: 'staff_order_id_missing' }

  const [orderRead, paymentRead] = await Promise.all([
    input.orders.findSnapshotByOrderId(orderId),
    input.payments.findByOrderId(orderId),
  ])

  if (!orderRead.ok) return { status: 'staff_check', reason: `order_snapshot_${orderRead.reason}` }
  if (!paymentRead.ok) return { status: 'staff_check', reason: `payment_lookup_${paymentRead.reason}` }
  if (!orderRead.snapshotJson) return { status: 'staff_check', reason: 'order_snapshot_not_found' }
  if (!paymentRead.payment) return { status: 'staff_check', reason: 'payment_record_not_found' }

  return buildInvoice({
    orderId,
    snapshotJson: orderRead.snapshotJson,
    payment: paymentRead.payment,
  })
}
