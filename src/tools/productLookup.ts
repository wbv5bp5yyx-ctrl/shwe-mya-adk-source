import { Autonomous, configuration, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsReaders } from '../adapters/botpressGoogleSheets'
import { toCustomerProductInquiryCard } from '../domain/customer-product'
import { currentYangonDate } from '../domain/catalog'


export default new Autonomous.Tool({
  name: 'lookupShweMyaProducts',
  description: 'Read the approved Products A:M catalog. An explicitly supplied SKU uses exact equality. Other queries search Product Name first and Category only after a completed zero-match name search. Multiple matches are ambiguous and must be handed to staff; never ask the customer to choose a row or variant. For a unique match, preserve imageAvailable even if price/expiry needs staff confirmation so the safe image can still be sent. Never expose SKU, internal row number, wholesale price, weight or image URLs.',
  input: z.object({
    query: z.string().optional().describe('Customer product name or keyword.'),
    sku: z.string().optional().describe('Exact SKU if the customer supplied one.'),
  }),
  output: z.object({
    status: z.string(),
    source: z.string().optional(),
    products: z.array(z.any()).optional(),
    reason: z.string().optional(),
  }),
  handler: async ({ query, sku }) => {
    const reader = createBotpressGoogleSheetsReaders({
      spreadsheetId: configuration.productSpreadsheetId,
      productsSheetName: 'Products',
      deliverySheetName: 'Delivery Rate',
    }).products

    const exactSku = (sku || query || '').trim()
    const isSku = Boolean(sku && sku.trim()) || /^SM-\d{3}$/i.test(exactSku)
    let rows
    let source = 'name'

    if (isSku) {
      const result = await reader.findByExactSku(exactSku)
      if (!result.ok) return { status: 'staff_check', reason: `sku_search_${result.reason}` }
      if (result.rows.length !== 1) {
        return result.rows.length === 0
          ? { status: 'not_found' }
          : { status: 'staff_check', reason: 'duplicate_sku_rows' }
      }
      rows = result.rows
      source = 'sku'
    } else {
      const term = (query || '').trim()
      if (!term) return { status: 'staff_check', reason: 'empty_product_query' }
      const nameRead = await reader.findByProductNameContains(term)
      if (!nameRead.ok) return { status: 'staff_check', reason: `name_search_${nameRead.reason}` }
      rows = nameRead.rows
      if (rows.length === 0) {
        const categoryRead = await reader.findByCategoryContains(term)
        if (!categoryRead.ok) return { status: 'staff_check', reason: `category_search_${categoryRead.reason}` }
        rows = categoryRead.rows
        source = 'category'
      }
      if (rows.length === 0) return { status: 'not_found' }
    }

    if (rows.length > 1) {
      return { status: 'staff_check', reason: 'ambiguous_product_match' }
    }

    const projected = toCustomerProductInquiryCard(rows[0], currentYangonDate())
    if (projected.status !== 'matched') return projected
    const p = projected.product
    return {
      status: 'matched',
      source,
      products: [{
        // SKU is internal tool context for the secure image sender; never display it.
        sku: p.sku,
        name: p.name,
        description: p.description,
        variant: p.variant,
        retailPrice: p.retailPrice,
        currency: p.currency,
        priceStatus: p.priceStatus,
        priceReason: p.priceReason,
        stockStatus: p.stockStatus,
        stockQuantity: p.stockQuantity,
        expiryStatus: p.expiryStatus,
        expiryDate: p.expiryDate,
        imageAvailable: p.imageAvailable,
      }],
    }
  },
})
