import { toCustomerProductCard, type CustomerProductCard } from '../domain/customer-product'
import type { ProductSearchResult } from '../domain/product-search'
import type { ProductCatalogReader } from '../ports/productCatalog'
import { lookupProductBySku, searchCustomerProducts } from './productSearch'

export type ProductInquiryResult =
  | {
      status: 'matched'
      source: 'name' | 'category' | 'sku'
      products: CustomerProductCard[]
      /** Count of matching rows deliberately withheld from customer display. */
      omittedCount?: number
      /** True when at least one withheld row needs staff verification. */
      staffCheckRequired?: boolean
      /** Stable reason codes only; never includes wholesale or raw sheet data. */
      staffCheckReasons?: string[]
    }
  | { status: 'not_found' }
  | { status: 'out_of_stock'; sku: string; name: string }
  | { status: 'expired' }
  | { status: 'staff_check'; reason: string }

function projectRows(
  result: Extract<ProductSearchResult, { status: 'matched' }>,
  yangonDate: string,
): ProductInquiryResult {
  const cards: CustomerProductCard[] = []
  const omittedReasons: string[] = []
  let firstOutOfStock: { sku: string; name: string } | null = null
  let expiredCount = 0
  let staffCheckCount = 0
  let outOfStockCount = 0

  for (const row of result.products) {
    const projected = toCustomerProductCard(row, yangonDate)
    if (projected.status === 'ready') {
      cards.push(projected.product)
      continue
    }

    if (projected.status === 'staff_check') {
      staffCheckCount++
      omittedReasons.push(projected.reason)
      continue
    }
    if (projected.status === 'expired') {
      expiredCount++
      omittedReasons.push('expired_product_excluded')
      continue
    }
    if (projected.status === 'out_of_stock') {
      outOfStockCount++
      firstOutOfStock = firstOutOfStock || {
        sku: projected.sku,
        name: projected.name,
      }
      omittedReasons.push('out_of_stock_product_excluded')
    }
  }

  // A malformed or unavailable row must not suppress other independently
  // verified products. Only safe cards are returned to the customer-facing tool.
  if (cards.length > 0) {
    return {
      status: 'matched',
      source: result.source,
      products: cards,
      ...(omittedReasons.length > 0
        ? {
            omittedCount: omittedReasons.length,
            staffCheckRequired: staffCheckCount > 0,
            staffCheckReasons: [...new Set(omittedReasons)],
          }
        : {}),
    }
  }

  if (staffCheckCount > 0) {
    return { status: 'staff_check', reason: [...new Set(omittedReasons)].join(',') }
  }
  if (expiredCount > 0 && outOfStockCount === 0) return { status: 'expired' }
  if (outOfStockCount > 0 && expiredCount === 0 && firstOutOfStock) {
    return { status: 'out_of_stock', ...firstOutOfStock }
  }
  if (expiredCount > 0 || outOfStockCount > 0) {
    return { status: 'staff_check', reason: 'no_customer_safe_products_in_matches' }
  }
  return { status: 'not_found' }
}

function resolve(
  result: ProductSearchResult | { status: 'category_lookup_required' },
  yangonDate: string,
): ProductInquiryResult {
  if (result.status === 'staff_check') return result
  if (result.status === 'not_found') return result
  if (result.status === 'matched') return projectRows(result, yangonDate)
  return { status: 'staff_check', reason: 'category_search_incomplete' }
}

/** Customer product inquiry never exposes raw ProductRow or wholesale price. */
export async function inquireByProductName(
  reader: ProductCatalogReader,
  query: string,
  yangonDate: string,
): Promise<ProductInquiryResult> {
  return resolve(await searchCustomerProducts(reader, query), yangonDate)
}

/** Exact SKU lookup for customer inquiry and checkout identity checks. */
export async function inquireBySku(
  reader: ProductCatalogReader,
  sku: string,
  yangonDate: string,
): Promise<ProductInquiryResult> {
  const result = await lookupProductBySku(reader, sku)
  return resolve(result, yangonDate)
}
