import { Autonomous, configuration, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsReaders } from '../adapters/botpressGoogleSheets'
import { toCustomerProductCard } from '../domain/customer-product'
import { quoteBasketWithDelivery } from '../services/deliveryQuote'

function currentYangonDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export default new Autonomous.Tool({
  name: 'quoteVerifiedDelivery',
  description: 'Calculate a delivery quote only after re-reading every exact SKU from Products and reading the active Delivery Rate A:F table once. Never accept model-supplied prices or weights. Do not expose weight calculations to customers. Japan domestic orders require staff packing selection, not per-kilogram quoting.',
  input: z.object({
    deliveryMode: z.enum(['JP_DOMESTIC_SIZE', 'JP_MYANMAR_PER_KG']).describe('Use domestic packing mode for Japan domestic shipments; per-kilogram mode only for Japan-to-Myanmar.'),
    origin: z.string().optional().describe('Required only for per-kilogram mode; exact Delivery Rate origin.'),
    destination: z.string().optional().describe('Required only for per-kilogram mode; exact Delivery Rate destination such as Yangon.'),
    lines: z.array(z.object({
      sku: z.string().regex(/^SM-\d{3}$/i),
      quantity: z.number().int().positive(),
    })).min(1).max(100),
  }),
  output: z.object({
    status: z.string(),
    currency: z.string().optional(),
    goodsSubtotal: z.number().optional(),
    deliveryFee: z.number().optional(),
    total: z.number().optional(),
    reason: z.string().optional(),
  }),
  handler: async ({ deliveryMode, origin, destination, lines }) => {
    if (deliveryMode === 'JP_DOMESTIC_SIZE') {
      return { status: 'staff_packing_required' }
    }
    if (deliveryMode === 'JP_MYANMAR_PER_KG' && origin && /(myanmar|မြန်မာ)/i.test(origin)) {
      return { status: 'redirect', reason: 'S_AND_M_STORE' }
    }
    if (!origin?.trim() || !destination?.trim()) {
      return { status: 'staff_check', reason: 'per_kg_route_missing' }
    }
    if (!/(japan|ဂျပန်|日本)/i.test(origin)) {
      return { status: 'staff_check', reason: 'unsupported_delivery_mode' }
    }
    const readers = createBotpressGoogleSheetsReaders({
      spreadsheetId: configuration.productSpreadsheetId,
      productsSheetName: 'Products',
      deliverySheetName: 'Delivery Rate',
    })
    const verifiedLines = []
    for (const line of lines) {
      const read = await readers.products.findByExactSku(line.sku)
      if (!read.ok) return { status: 'staff_check', reason: `product_read_${read.reason}` }
      if (read.rows.length !== 1) return { status: 'staff_check', reason: 'sku_missing_or_duplicated' }
      const row = read.rows[0]
      const product = toCustomerProductCard(row, currentYangonDate())
      if (product.status !== 'ready') {
        return product.status === 'staff_check'
          ? { status: 'staff_check', reason: product.reason }
          : { status: product.status }
      }
      const stock = typeof row.stock === 'number' ? row.stock : Number(String(row.stock).trim())
      if (!Number.isSafeInteger(stock) || stock < line.quantity) {
        return { status: 'out_of_stock', reason: 'requested_quantity_exceeds_verified_stock' }
      }
      if (row.weightKg === null || !Number.isFinite(row.weightKg) || row.weightKg <= 0) {
        return { status: 'staff_check', reason: 'product_weight_unverified' }
      }
      verifiedLines.push({
        quantity: line.quantity,
        unitPrice: product.product.retailPrice,
        currency: product.product.currency,
        sale: false,
        unitWeightKg: row.weightKg,
      })
    }

    const quote = await quoteBasketWithDelivery({
      reader: readers.deliveryRates,
      origin,
      destination,
      lines: verifiedLines,
    })
    if (quote.status === 'redirect') return { status: 'redirect', reason: 'S_AND_M_STORE' }
    if (quote.status !== 'quoted') return { status: 'staff_check', reason: quote.reason }
    return {
      status: 'quoted',
      currency: quote.basket.currency,
      goodsSubtotal: quote.basket.goodsSubtotal,
      deliveryFee: quote.basket.deliveryFee,
      total: quote.basket.total,
    }
  },
})
