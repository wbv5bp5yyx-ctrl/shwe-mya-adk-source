import { parseOrderSnapshot } from '../domain/order-snapshot'
import type { NewOrderRecord, OrderStore } from '../ports/orderStore'

export type PendingOrderResult =
  | { status: 'created'; rowNumber: number }
  | { status: 'duplicate' }
  | { status: 'staff_check'; reason: string }

/** Writes only Pending orders. Order IDs remain assigned later by staff. */
export async function appendPendingOrder(
  store: OrderStore,
  order: NewOrderRecord,
  idempotencyKey: string,
): Promise<PendingOrderResult> {
  if (!idempotencyKey.trim() || !order.customerPlatformId.trim() ||
      !order.customerName.trim() || !order.phone.trim() || !order.address.trim() ||
      !order.requestedDeliveryAt.trim() || !order.products.trim() || !order.quantities.trim()) {
    return { status: 'staff_check', reason: 'required_order_fields_missing' }
  }
  const snapshot = parseOrderSnapshot(order.orderLineSnapshotJson)
  if (!snapshot || snapshot.currency !== order.currency ||
      Math.abs(snapshot.goodsSubtotal - order.goodsSubtotal) > 0.000001 ||
      Math.abs(snapshot.deliveryFee - order.deliveryFee) > 0.000001 ||
      Math.abs(snapshot.total - order.total) > 0.000001) {
    return { status: 'staff_check', reason: 'order_snapshot_mismatch' }
  }
  try {
    const result = await store.appendPendingOrder({ ...order, status: 'Pending' }, idempotencyKey.trim())
    if (!result.ok) return result.reason === 'duplicate'
      ? { status: 'duplicate' }
      : { status: 'staff_check', reason: `order_write_${result.reason}` }
    if (!Number.isSafeInteger(result.rowNumber) || result.rowNumber < 2) {
      return { status: 'staff_check', reason: 'order_write_row_unverified' }
    }
    return { status: 'created', rowNumber: result.rowNumber }
  } catch {
    return { status: 'staff_check', reason: 'order_write_unavailable' }
  }
}
