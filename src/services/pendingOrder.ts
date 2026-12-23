import { parseOrderSnapshot } from '../domain/order-snapshot'
import type { NewOrderRecord, OrderStore } from '../ports/orderStore'

export type PendingOrderResult =
  | { status: 'created'; rowNumber: number; orderId: string }
  | { status: 'duplicate' }
  | { status: 'staff_check'; reason: string }

/** Writes only Pending orders with a system-generated Order ID. */
export async function appendPendingOrder(
  store: OrderStore,
  order: NewOrderRecord,
  idempotencyKey: string,
): Promise<PendingOrderResult> {
  if (!idempotencyKey.trim() ||
      !order.customerName.trim() || !order.phone.trim() || !order.address.trim() ||
      !order.preferredDeliveryDate.trim() || !order.preferredDeliveryTime.trim() ||
      !order.createdAt.trim() || !order.products.trim() || !order.quantities.trim()) {
    return { status: 'staff_check', reason: 'required_order_fields_missing' }
  }
  const productEntries = order.products.split(';').map(value => value.trim()).filter(Boolean)
  const quantityEntries = order.quantities.split(';').map(value => value.trim()).filter(Boolean)
  if (productEntries.length !== quantityEntries.length ||
      quantityEntries.some(value => !/^\d+$/.test(value) || Number(value) <= 0)) {
    return { status: 'staff_check', reason: 'order_product_quantity_mismatch' }
  }
  const snapshot = parseOrderSnapshot(order.orderLineSnapshotJson)
  if (!snapshot || snapshot.currency !== order.currency ||
      snapshot.lines.length !== productEntries.length ||
      Math.abs(snapshot.goodsSubtotal - order.goodsSubtotal) > 0.000001 ||
      Math.abs(snapshot.deliveryFee - order.deliveryFee) > 0.000001 ||
      Math.abs(snapshot.total - order.total) > 0.000001 ||
      snapshot.lines.some((line, index) => line.quantity !== Number(quantityEntries[index]))) {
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
    if (!/^SM-[A-Z2-9]{8}$/.test(result.orderId)) {
      return { status: 'staff_check', reason: 'order_id_unverified' }
    }
    return { status: 'created', rowNumber: result.rowNumber, orderId: result.orderId }
  } catch {
    return { status: 'staff_check', reason: 'order_write_unavailable' }
  }
}
