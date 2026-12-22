import { Autonomous, configuration, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsReaders } from '../adapters/botpressGoogleSheets'
import { createBotpressGoogleSheetsTransactions, readProductionOrdersHeaders } from '../adapters/botpressGoogleSheetsTransactions'
import { toCustomerProductCard } from '../domain/customer-product'
import { createDomesticOrderSnapshot, createOrderSnapshot, type OrderSnapshotLine } from '../domain/order-snapshot'
import { normalizeExpiryDate } from '../domain/catalog'
import { appendPendingOrder } from '../services/pendingOrder'
import { quoteBasketWithDelivery } from '../services/deliveryQuote'

function currentYangonDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function stableRequestKey(input: Record<string, unknown>): string {
  const text = JSON.stringify(input)
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `sm-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

export function createSubmitOrderTool(context: { conversationId: string; confirmationMessageId: string; messengerPsid: string }) {
  return new Autonomous.Tool({
  name: 'submitConfirmedOrder',
  description: 'Append exactly one customer-confirmed order to the approved Orders A:T sheet. Re-read exact SKUs and delivery data, build an immutable snapshot, and use idempotency. Call only after the customer confirms the complete order summary. Never claim an Order ID or staff notification was sent; Apps Script handles those asynchronously.',
  input: z.object({
    customerName: z.string().min(1),
    phone: z.string().min(1),
    address: z.string().min(1),
    preferredDeliveryDate: z.string().min(1),
    preferredDeliveryTime: z.string().min(1),
    deliveryMode: z.enum(['JP_DOMESTIC_SIZE', 'JP_MYANMAR_PER_KG']),
    origin: z.string().optional().describe('Required only for Japan-to-Myanmar per-kg mode; use the exact Delivery Rate route origin.'),
    destination: z.string().optional().describe('Required only for Japan-to-Myanmar per-kg mode; use the exact Delivery Rate destination, often a Myanmar city.'),
    destinationPrefecture: z.string().optional(),
    destinationCity: z.string().optional(),
    lines: z.array(z.object({
      sku: z.string().regex(/^SM-\d{3}$/i),
      quantity: z.number().int().positive(),
    })).min(1).max(100),
  }),
  output: z.object({
    status: z.enum(['submitted_pending_staff_review', 'duplicate', 'staff_check', 'redirect']),
    orderWriteConfirmed: z.boolean(),
    deliveryMode: z.enum(['JP_DOMESTIC_SIZE', 'JP_MYANMAR_PER_KG']).optional(),
    reason: z.string().optional(),
  }),
  handler: async (input) => {
    if (!context.conversationId.trim() || !context.confirmationMessageId.trim()) {
      return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'trusted_idempotency_context_missing' }
    }
    const psid = context.messengerPsid.trim()
    if (psid && !/^\d{5,30}$/.test(psid)) {
      return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'invalid_messenger_psid' }
    }
    const readers = createBotpressGoogleSheetsReaders({
      spreadsheetId: configuration.productSpreadsheetId,
      productsSheetName: 'Products',
      deliverySheetName: 'Delivery Rate',
    })
    const lines: OrderSnapshotLine[] = []
    for (const requested of input.lines) {
      const read = await readers.products.findByExactSku(requested.sku)
      if (!read.ok) return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: `product_read_${read.reason}` }
      if (read.rows.length !== 1) return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'sku_missing_or_duplicated' }
      const row = read.rows[0]
      const projected = toCustomerProductCard(row, currentYangonDate())
      if (projected.status !== 'ready') {
        return {
          status: 'staff_check' as const,
          orderWriteConfirmed: false,
          reason: projected.status === 'staff_check' ? projected.reason : projected.status,
        }
      }
      const stock = typeof row.stock === 'number' ? row.stock : Number(String(row.stock).trim())
      if (!Number.isSafeInteger(stock) || stock < requested.quantity) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'insufficient_or_invalid_stock' }
      }
      if (row.weightKg === null || !Number.isFinite(row.weightKg) || row.weightKg <= 0) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'product_weight_unverified' }
      }
      const normalizedExpiry = row.expiryDate.trim() ? normalizeExpiryDate(row.expiryDate) : null
      if (row.expiryDate.trim() && !normalizedExpiry) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'expiry_date_unverified' }
      }
      lines.push({
        sku: row.sku,
        productName: row.name,
        description: row.description,
        variant: row.variant,
        quantity: requested.quantity,
        unitPrice: projected.product.retailPrice,
        currency: projected.product.currency,
        unitWeightKg: row.weightKg,
        expiryDate: normalizedExpiry?.iso ?? '',
        sale: false,
        priceSource: 'retail_price',
      })
    }

    const capturedAt = new Date().toISOString()
    let snapshotJson: string
    let goodsSubtotal: number
    let deliveryFee: number
    let total: number
    const isDomesticJapan = input.deliveryMode === 'JP_DOMESTIC_SIZE'

    if (isDomesticJapan) {
      if (!input.destinationPrefecture?.trim() || !input.destinationCity?.trim()) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'domestic_prefecture_or_city_missing' }
      }
      const snapshot = createDomesticOrderSnapshot({
        capturedAt,
        lines,
        destinationPrefecture: input.destinationPrefecture,
        destinationCity: input.destinationCity,
      })
      if (!snapshot.ok) return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: snapshot.reason }
      snapshotJson = snapshot.json
      goodsSubtotal = snapshot.snapshot.goodsSubtotal
      deliveryFee = 0
      total = goodsSubtotal
    } else {
      if (!input.origin?.trim() || !input.destination?.trim()) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'per_kg_route_missing' }
      }
      if (input.deliveryMode === 'JP_MYANMAR_PER_KG' && /(myanmar|မြန်မာ)/i.test(input.origin)) {
        return { status: 'redirect' as const, orderWriteConfirmed: false, reason: 'S_AND_M_STORE' }
      }
      if (input.deliveryMode !== 'JP_MYANMAR_PER_KG' || !/(japan|ဂျပန်|日本)/i.test(input.origin)) {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'unsupported_delivery_mode' }
      }
      const quote = await quoteBasketWithDelivery({
        reader: readers.deliveryRates,
        origin: input.origin,
        destination: input.destination,
        lines: lines.map(line => ({
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          currency: line.currency,
          sale: line.sale,
          unitWeightKg: line.unitWeightKg,
        })),
      })
      if (quote.status === 'redirect') {
        return { status: 'redirect' as const, orderWriteConfirmed: false, reason: 'S_AND_M_STORE' }
      }
      if (quote.status !== 'quoted') {
        return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: quote.reason }
      }
      const snapshot = createOrderSnapshot({
        capturedAt,
        lines,
        deliveryRoute: { origin: input.origin, destination: input.destination, routeCode: quote.route.routeCode },
        deliveryRatePerKg: quote.route.ratePerKg,
        deliveryFee: quote.basket.deliveryFee,
      })
      if (!snapshot.ok) return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: snapshot.reason }
      snapshotJson = snapshot.json
      goodsSubtotal = snapshot.snapshot.goodsSubtotal
      deliveryFee = snapshot.snapshot.deliveryFee
      total = snapshot.snapshot.total
    }

    const record = {
      messengerPsid: psid,
      customerName: input.customerName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      preferredDeliveryDate: input.preferredDeliveryDate.trim(),
      preferredDeliveryTime: input.preferredDeliveryTime.trim(),
      createdAt: capturedAt,
      products: lines.map(line => line.productName).join(';'),
      quantities: lines.map(line => String(line.quantity)).join(';'),
      goodsSubtotal,
      deliveryFee,
      total,
      currency: lines[0].currency,
      status: 'Pending' as const,
      orderLineSnapshotJson: snapshotJson,
    }
    const key = stableRequestKey({
      conversationId: context.conversationId,
      confirmationMessageId: context.confirmationMessageId,
      customerName: record.customerName,
      phone: record.phone,
      address: record.address,
      preferredDeliveryDate: record.preferredDeliveryDate,
      preferredDeliveryTime: record.preferredDeliveryTime,
      products: record.products,
      quantities: record.quantities,
    })
    const requiredHeaders = [
      'Order ID', 'Customer ID', 'Customer Name', 'Telegram/User ID', 'Products',
      'Quantity', 'Subtotal', 'Delivery Fee', 'Total', 'Address', 'Order Status',
      'Created At', 'Notification Sent', 'Notified At', 'Phone Number',
      'Preferred Delivery Date', 'Preferred Delivery Time', 'Messenger PSID',
      'Last Customer At', 'Order Line Snapshot JSON',
    ]
    let liveHeaders: string[] | null
    try {
      liveHeaders = await readProductionOrdersHeaders(configuration.productSpreadsheetId)
    } catch {
      return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'orders_header_read_failed' }
    }
    if (!liveHeaders || liveHeaders.length !== 20 || liveHeaders.some((value, index) => value !== requiredHeaders[index])) {
      return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: 'orders_header_schema_mismatch' }
    }

    const stores = createBotpressGoogleSheetsTransactions({
      spreadsheetId: configuration.productSpreadsheetId,
      ordersSheetName: 'Orders',
      paymentsSheetName: 'Payments',
    })
    const result = await appendPendingOrder(stores.orders, record, key)
    if (result.status === 'duplicate') {
      return { status: 'duplicate' as const, orderWriteConfirmed: false }
    }
    if (result.status !== 'created') {
      return { status: 'staff_check' as const, orderWriteConfirmed: false, reason: result.reason }
    }
    return { status: 'submitted_pending_staff_review' as const, orderWriteConfirmed: true, deliveryMode: input.deliveryMode }
  },
  })
}
