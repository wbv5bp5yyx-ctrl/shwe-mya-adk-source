import type { PaymentRecord } from '../domain/payment-lifecycle'

export type PaymentReadResult =
  | { ok: true; payment: PaymentRecord | null }
  | { ok: false; reason: 'unavailable' | 'permission' | 'timeout' | 'invalid_response' }

/** Read-only payment lookup. Staff verification remains owned by the trusted staff workflow. */
export interface PaymentStore {
  findByOrderId(orderId: string): Promise<PaymentReadResult>
}
