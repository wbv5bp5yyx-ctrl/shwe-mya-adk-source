import type { PaymentRecord, PaymentStatus } from './payment-lifecycle'

export type OrderStatus =
  | 'pending_staff_confirmation'
  | 'confirmed'
  | 'awaiting_payment'
  | 'payment_pending_verification'
  | 'paid'
  | 'cancelled'

export interface OrderRecord {
  idempotencyKey: string
  customerPlatformId: string
  orderId?: string
  status: OrderStatus
  paymentStatus: PaymentStatus
}

export type OrderTransition =
  | { ok: true; order: OrderRecord }
  | { ok: false; reason: 'missing_customer_identity' | 'staff_only' | 'invalid_order_id' | 'order_already_numbered' | 'invalid_status' }

/**
 * The staff member assigns the human-facing Order ID after confirming the order.
 * This function does not generate IDs or write to Sheets.
 */
export function assignStaffOrderId(
  order: OrderRecord,
  input: { actorRole: 'staff' | 'customer'; orderId: string },
): OrderTransition {
  if (input.actorRole !== 'staff') return { ok: false, reason: 'staff_only' }
  if (!order.customerPlatformId.trim()) return { ok: false, reason: 'missing_customer_identity' }
  if (order.orderId) return { ok: false, reason: 'order_already_numbered' }
  if (order.status !== 'pending_staff_confirmation') return { ok: false, reason: 'invalid_status' }
  const orderId = input.orderId.trim()
  if (!orderId) return { ok: false, reason: 'invalid_order_id' }

  return {
    ok: true,
    order: {
      ...order,
      orderId,
      status: 'confirmed',
    },
  }
}

export function markOrderAwaitingPayment(order: OrderRecord): OrderTransition {
  if (!order.orderId || order.status !== 'confirmed') {
    return { ok: false, reason: 'invalid_status' }
  }
  return {
    ok: true,
    order: { ...order, status: 'awaiting_payment' },
  }
}

export function syncPaymentStatus(
  order: OrderRecord,
  paymentStatus: PaymentStatus,
): OrderRecord {
  const status: OrderStatus =
    paymentStatus === 'paid' ? 'paid'
    : paymentStatus === 'pending_staff_verification' ? 'payment_pending_verification'
    : order.status
  return { ...order, paymentStatus, status }
}
