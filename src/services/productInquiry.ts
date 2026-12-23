import type { ProductRow } from '../domain/catalog'
import { toCustomerProductCard, type CustomerProductCard } from '../domain/customer-product'
import type { ProductSearchResult } from '../domain/product-search'
import type { ProductCatalogReader } from '../ports/productCatalog'
import { lookupProductBySku, searchCustomerProducts } from './productSearch'

export type ProductInquiryResult =
  | { status: 'matched'; source: 'name' | 'category' | 'sku'; products: CustomerProductCard[] }
  | { status: 'not_found' }
  | { status: 'out_of_stock'; sku: string; name: string }
  | { status: 'expired' }
  | { status: 'staff_check'; reason: string }

function projectRows(result: Extract<ProductSearchResult, { status: 'matched' }>, yangonDate: string): ProductInquiryResult {
  const cards: CustomerProductCard[] = []
  for (const row of result.products) {
    const projected = toCustomerProductCard(row, yangonDate)
    if (projected.status === 'staff_check') return projected
    if (projected.status === 'expired') return { status: 'expired' }
    if (projected.status === 'out_of_stock') return projected
    cards.push(projected.product)
  }
  return cards.length
    ? { status: 'matched', source: result.source, products: cards }
    : { status: 'not_found' }
}

function resolve(result: ProductSearchResult | { status: 'category_lookup_required' }, yangonDate: string): ProductInquiryResult {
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
