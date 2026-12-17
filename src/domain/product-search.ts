import type { ProductRow } from './catalog'

export type SheetRead<T> =
  | { ok: true; rows: T[] }
  | { ok: false; reason: 'timeout' | 'permission' | 'unavailable' | 'invalid_response' }

export type ProductSearchResult =
  | { status: 'matched'; source: 'name' | 'category' | 'sku'; products: ProductRow[] }
  | { status: 'not_found' }
  | { status: 'staff_check'; reason: string }

/**
 * Product discovery rule:
 * 1. Search Product Name (column B) by partial match.
 * 2. Search Category (column D) only after a successful name query returns zero rows.
 * 3. A read error is never treated as zero results.
 */
export function resolveProductSearch(
  nameRead: SheetRead<ProductRow>,
  categoryRead?: SheetRead<ProductRow>,
): ProductSearchResult | { status: 'category_lookup_required' } {
  if (!nameRead.ok) return { status: 'staff_check', reason: `name_search_${nameRead.reason}` }
  if (nameRead.rows.length > 0) return { status: 'matched', source: 'name', products: nameRead.rows }

  if (!categoryRead) return { status: 'category_lookup_required' }
  if (!categoryRead.ok) return { status: 'staff_check', reason: `category_search_${categoryRead.reason}` }
  if (categoryRead.rows.length > 0) return { status: 'matched', source: 'category', products: categoryRead.rows }
  return { status: 'not_found' }
}

/** Checkout must use an exact SKU lookup, never a fuzzy product-name result. */
export function resolveSkuLookup(read: SheetRead<ProductRow>): ProductSearchResult {
  if (!read.ok) return { status: 'staff_check', reason: `sku_lookup_${read.reason}` }
  if (read.rows.length === 0) return { status: 'not_found' }
  if (read.rows.length > 1) return { status: 'staff_check', reason: 'duplicate_sku_rows' }
  return { status: 'matched', source: 'sku', products: read.rows }
}
