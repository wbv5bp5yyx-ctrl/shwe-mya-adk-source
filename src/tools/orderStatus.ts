import { Autonomous, configuration, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsTransactionClient, createBotpressGoogleSheetsTransactions } from '../adapters/botpressGoogleSheetsTransactions'
import { parseOrderSnapshot } from '../domain/order-snapshot'

export default new Autonomous.Tool({
  name: 'lookupExistingOrderStatus',
  description: 'Read an existing order by exact staff-assigned Order ID from Orders column A and verify the registered phone. Read payment status separately from Payments column B. Never write, change status, generate invoices, or invent packing/tracking fields.',
  input: z.object({
    orderId: z.string().min(1),
    registeredPhone: z.string().min(1),
    messengerPsid: z.string().optional().describe('Exact current Messenger PSID if available; never guess or substitute.'),
  }),
  output: z.object({
    status: z.enum(['matched', 'packing_pending', 'not_found', 'staff_check']),
    orderStatus: z.string().optional(),
    paymentStatus: z.string().optional(),
    total: z.number().optional(),
    currency: z.string().optional(),
    packingType: z.string().optional(),
    trackingAvailable: z.boolean().optional(),
    reason: z.string().optional(),
  }),
  handler: async ({ orderId, registeredPhone, messengerPsid }) => {
    const client = createBotpressGoogleSheetsTransactionClient()
    let matches
    try {
      matches = await client.findRows({
        spreadsheetId: configuration.productSpreadsheetId,
        sheetName: 'Orders',
        column: 'A',
        value: orderId.trim(),
      })
    } catch {
      return { status: 'staff_check' as const, reason: 'orders_lookup_unavailable' }
    }
    if (!Array.isArray(matches)) return { status: 'staff_check' as const, reason: 'orders_lookup_invalid_response' }
    if (matches.length === 0) return { status: 'not_found' as const }
    if (matches.length !== 1 || !Array.isArray(matches[0].values) || matches[0].values.length < 20) {
      return { status: 'staff_check' as const, reason: 'order_match_not_unique_or_incomplete' }
    }
    const row = matches[0].values
    if (String(row[0] ?? '').trim() !== orderId.trim()) {
      return { status: 'staff_check' as const, reason: 'order_id_exact_match_failed' }
    }
    const normalizedPhone = String(registeredPhone).replace(/\D/g, '')
    const rowPhone = String(row[14] ?? '').replace(/\D/g, '')
    if (!normalizedPhone || rowPhone !== normalizedPhone) {
      return { status: 'staff_check' as const, reason: 'registered_phone_mismatch' }
    }
    const psid = (messengerPsid || '').trim()
    if (psid && String(row[17] ?? '').trim() !== psid) {
      return { status: 'staff_check' as const, reason: 'messenger_identity_mismatch' }
    }
    const snapshot = parseOrderSnapshot(String(row[19] ?? ''))
    if (!snapshot) return { status: 'staff_check' as const, reason: 'order_snapshot_invalid' }
    const rowSubtotal = Number(row[6])
    const rowDeliveryFee = Number(row[7])
    const rowTotal = Number(row[8])
    if (![rowSubtotal, rowDeliveryFee, rowTotal].every(Number.isFinite) ||
        rowSubtotal !== snapshot.goodsSubtotal || rowDeliveryFee !== snapshot.deliveryFee ||
        rowTotal !== snapshot.total || rowTotal !== rowSubtotal + rowDeliveryFee) {
      return { status: 'staff_check' as const, reason: 'orders_snapshot_amount_mismatch' }
    }

    const stores = createBotpressGoogleSheetsTransactions({
      spreadsheetId: configuration.productSpreadsheetId,
      ordersSheetName: 'Orders',
      paymentsSheetName: 'Payments',
    })
    const payment = await stores.payments.findByOrderId(orderId.trim())
    if (!payment.ok) return { status: 'staff_check' as const, reason: `payment_lookup_${payment.reason}` }
    if (payment.payment && (payment.payment.amount !== snapshot.total || payment.payment.currency !== snapshot.currency)) {
      return { status: 'staff_check' as const, reason: 'payment_amount_or_currency_mismatch' }
    }
    const paymentStatus = payment.payment?.status === 'paid'
      ? 'Paid'
      : payment.payment?.status === 'rejected'
        ? 'Rejected'
        : payment.payment?.status === 'not_received'
          ? 'Not received'
          : 'Awaiting staff verification'
    const packingType = snapshot.version === 2 && snapshot.packingType.trim()
      ? snapshot.packingType
      : undefined
    const orderStatus = String(row[10] ?? '').trim()
    if (snapshot.version === 2 && !packingType) {
      return {
        status: 'packing_pending' as const,
        orderStatus,
        paymentStatus,
        currency: snapshot.currency,
        trackingAvailable: false,
      }
    }
    const total = rowTotal
    if (!Number.isFinite(total) || total <= 0) {
      return { status: 'staff_check' as const, reason: 'order_total_invalid' }
    }
    return {
      status: 'matched' as const,
      orderStatus,
      paymentStatus,
      total,
      currency: snapshot.currency,
      packingType,
      trackingAvailable: false,
    }
  },
})
