export interface NewOrderRecord {
  /** Messenger PSID is taken from the trusted inbound channel context. */
  messengerPsid: string
  customerName: string
  phone: string
  address: string
  preferredDeliveryDate: string
  preferredDeliveryTime: string
  createdAt: string
  products: string
  quantities: string
  goodsSubtotal: number
  deliveryFee: number
  total: number
  currency: 'Ks' | '¥'
  status: 'Pending'
  orderLineSnapshotJson: string
}

/**
 * Orders adapter contract. It must append one A:T row without generating an Order ID in the bot:
 * A Order ID blank; Apps Script generates it before the staff Telegram notification; B Customer ID blank; C customer name;
 * D Telegram/User ID blank; E products; F quantities; G subtotal; H delivery fee;
 * I total; J address; K Pending; L created time; M/N notification fields;
 * O phone; P/Q preferred delivery date/time; R Messenger PSID; S Last Customer At;
 * T immutable order snapshot JSON.
 */
export interface OrderStore {
  appendPendingOrder(order: NewOrderRecord, idempotencyKey: string): Promise<
    | { ok: true; rowNumber: number }
    | { ok: false; reason: 'duplicate' | 'unavailable' | 'invalid_response' }
  >
}
