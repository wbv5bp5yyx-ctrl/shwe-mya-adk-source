export interface NewOrderRecord {
  customerPlatformId: string
  customerName: string
  phone: string
  address: string
  requestedDeliveryAt: string
  products: string
  quantities: string
  goodsSubtotal: number
  deliveryFee: number
  total: number
  currency: 'Ks' | '¥'
  status: 'Pending'
  orderLineSnapshotJson: string
}

/** Orders writer contract. Implementations must append a row and persist snapshot in column T. */
export interface OrderStore {
  appendPendingOrder(order: NewOrderRecord, idempotencyKey: string): Promise<
    | { ok: true; rowNumber: number }
    | { ok: false; reason: 'duplicate' | 'unavailable' | 'invalid_response' }
  >
}
