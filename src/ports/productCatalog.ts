import type { ProductRow } from '../domain/catalog'
import type { SheetRead } from '../domain/product-search'

/**
 * Read-only port for the approved Products sheet.
 * Implementations must read columns A:M and must not write to the sheet.
 * The concrete Google Sheets/Botpress integration is intentionally not wired
 * until its credentials, integration actions, and runtime behavior are verified.
 */
export interface ProductCatalogReader {
  findByProductNameContains(query: string): Promise<SheetRead<ProductRow>>
  findByCategoryContains(query: string): Promise<SheetRead<ProductRow>>
  findByExactSku(sku: string): Promise<SheetRead<ProductRow>>
  findByRowNumber(rowNumber: number): Promise<SheetRead<ProductRow>>
}
