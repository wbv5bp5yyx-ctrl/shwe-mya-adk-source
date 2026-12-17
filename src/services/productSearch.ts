import type { ProductSearchResult, SheetRead } from '../domain/product-search'
import { resolveProductSearch, resolveSkuLookup } from '../domain/product-search'
import type { ProductCatalogReader } from '../ports/productCatalog'
import type { ProductRow } from '../domain/catalog'

/**
 * Name-first customer search. Category is queried only after the name lookup
 * succeeded and returned zero rows. Errors stop the flow immediately.
 */
export async function searchCustomerProducts(
  reader: ProductCatalogReader,
  query: string,
): Promise<ProductSearchResult> {
  const term = query.trim()
  if (!term) return { status: 'staff_check', reason: 'empty_search_query' }

  const nameRead = await reader.findByProductNameContains(term)
  if (!nameRead.ok || nameRead.rows.length > 0) {
    return resolveProductSearch(nameRead)
  }

  const categoryRead = await reader.findByCategoryContains(term)
  return resolveProductSearch(nameRead, categoryRead)
}

/** Exact SKU lookup for checkout and product identity checks. */
export async function lookupProductBySku(
  reader: ProductCatalogReader,
  sku: string,
): Promise<ProductSearchResult> {
  const exactSku = sku.trim()
  if (!exactSku) return { status: 'staff_check', reason: 'empty_sku' }
  const read: SheetRead<ProductRow> = await reader.findByExactSku(exactSku)
  return resolveSkuLookup(read)
}
