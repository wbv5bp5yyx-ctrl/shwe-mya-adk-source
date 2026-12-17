export type PaymentStatus =
  | 'not_received'
  | 'pending_staff_verification'
  | 'paid'
  | 'rejected'

export interface PaymentRecord {
  orderId: string
  amount: number
  currency: 'Ks' | '¥'
  status: PaymentStatus
  proofReference?: string
  verifiedBy?: string
  verifiedAt?: string
}

export type PaymentTransition =
  | { ok: true; payment: PaymentRecord }
  | { ok: false; reason: 'invalid_proof' | 'already_paid' | 'not_pending_verification' | 'staff_only' | 'invalid_verification' }

/** Receiving an image or screenshot only records proof as pending verification. */
export function recordPaymentProof(
  payment: PaymentRecord,
  proofReference: string,
): PaymentTransition {
  if (payment.status === 'paid') return { ok: false, reason: 'already_paid' }
  if (!proofReference.trim()) return { ok: false, reason: 'invalid_proof' }
  return {
    ok: true,
    payment: {
      ...payment,
      status: 'pending_staff_verification',
      proofReference: proofReference.trim(),
      verifiedBy: undefined,
      verifiedAt: undefined,
    },
  }
}

/** Only an identified staff actor can verify a pending payment. The actor role and staff ID must come from trusted server-side authentication, never customer input. */
export function verifyPayment(
  payment: PaymentRecord,
  input: { actorRole: 'staff' | 'customer'; staffId: string; verifiedAt: string; decision: 'approve' | 'reject' },
): PaymentTransition {
  if (input.actorRole !== 'staff') return { ok: false, reason: 'staff_only' }
  if (payment.status !== 'pending_staff_verification') {
    return { ok: false, reason: 'not_pending_verification' }
  }
  if (!input.staffId.trim() || !input.verifiedAt.trim() || !Number.isFinite(payment.amount) || payment.amount <= 0 || !payment.orderId.trim()) {
    return { ok: false, reason: 'invalid_verification' }
  }
  return {
    ok: true,
    payment: {
      ...payment,
      status: input.decision === 'approve' ? 'paid' : 'rejected',
      verifiedBy: input.staffId.trim(),
      verifiedAt: input.verifiedAt,
    },
  }
}
