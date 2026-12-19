import type { DeliveryRoute } from '../domain/delivery'
import { mapDeliveryRouteRow } from '../domain/delivery-row'
import type { ProductRow } from '../domain/catalog'
import { mapProductRow } from '../domain/product-row'
import type { SheetRead } from '../domain/product-search'
import type { ProductCatalogReader } from '../ports/productCatalog'
import type { DeliveryRateReader } from '../ports/deliveryRates'

/**
 * Narrow boundary around the Botpress Google Sheets getValues action.
 *
 * Bind readValues to the generated ADK integration action in the development
 * project after `adk dev` has generated the dependency types. This file does
 * not contain credentials and cannot write to a spreadsheet.
 */
export interface GoogleSheetsReadClient {
  getValues(input: {
    spreadsheetId: string
    range: string
    majorDimension: 'ROWS'
  }): Promise<unknown>
}

export interface GoogleSheetsReaderConfig {
  spreadsheetId: string
  productsSheetName?: string
  deliverySheetName?: string
}

function normalizeValues(result: unknown): unknown[][] | null {
  if (Array.isArray(result)) {
    return result.every(Array.isArray) ? result as unknown[][] : null
  }
  if (!result || typeof result !== 'object') return null
  const record = result as Record<string, unknown>
  const candidates = [record.values, record.data]
  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.every(Array.isArray)) {
      return candidate as unknown[][]
    }
    if (candidate && typeof candidate === 'object') {
      const nested = (candidate as Record<string, unknown>).values
      if (Array.isArray(nested) && nested.every(Array.isArray)) return nested as unknown[][]
    }
  }
  return null
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`
}

function isBlankRow(row: unknown[]): boolean {
  return row.every(value => value === null || value === undefined || String(value).trim() === '')
}

async function readRange(
  client: GoogleSheetsReadClient,
  spreadsheetId: string,
  range: string,
): Promise<SheetRead<unknown[]>> {
  if (!spreadsheetId.trim()) return { ok: false, reason: 'unavailable' }
  try {
    const raw = await client.getValues({ spreadsheetId, range, majorDimension: 'ROWS' })
    const values = normalizeValues(raw)
    if (!values) return { ok: false, reason: 'invalid_response' }
    return { ok: true, rows: values.filter(row => !isBlankRow(row)) }
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (message.includes('permission') || message.includes('forbidden') || message.includes('unauthorized')) {
      return { ok: false, reason: 'permission' }
    }
    if (message.includes('timeout') || message.includes('timed out')) {
      return { ok: false, reason: 'timeout' }
    }
    return { ok: false, reason: 'unavailable' }
  }
}

async function readProducts(
  client: GoogleSheetsReadClient,
  config: GoogleSheetsReaderConfig,
): Promise<SheetRead<ProductRow>> {
  const sheet = quoteSheetName(config.productsSheetName ?? 'Products')
  const result = await readRange(client, config.spreadsheetId, `${sheet}!A2:M`)
  if (!result.ok) return result
  const rows: ProductRow[] = []
  for (const row of result.rows) {
    const mapped = mapProductRow(row)
    if (!mapped) return { ok: false, reason: 'invalid_response' }
    rows.push(mapped)
  }
  return { ok: true, rows }
}

/** Read-only ProductCatalogReader backed by one A:M range read per lookup. */
export class GoogleSheetsProductCatalogReader implements ProductCatalogReader {
  constructor(
    private readonly client: GoogleSheetsReadClient,
    private readonly config: GoogleSheetsReaderConfig,
  ) {}

  async findByProductNameContains(query: string): Promise<SheetRead<ProductRow>> {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return { ok: false, reason: 'invalid_response' }
    const read = await readProducts(this.client, this.config)
    if (!read.ok) return read
    return { ok: true, rows: read.rows.filter(row => row.name.toLocaleLowerCase().includes(term)) }
  }

  async findByCategoryContains(query: string): Promise<SheetRead<ProductRow>> {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return { ok: false, reason: 'invalid_response' }
    const read = await readProducts(this.client, this.config)
    if (!read.ok) return read
    return { ok: true, rows: read.rows.filter(row => row.category.toLocaleLowerCase().includes(term)) }
  }

  async findByExactSku(sku: string): Promise<SheetRead<ProductRow>> {
    const exact = sku.trim()
    if (!exact) return { ok: false, reason: 'invalid_response' }
    const read = await readProducts(this.client, this.config)
    if (!read.ok) return read
    return { ok: true, rows: read.rows.filter(row => row.sku === exact) }
  }
}

/** Read-only DeliveryRateReader backed by one A:F range read per quote attempt. */
export class GoogleSheetsDeliveryRateReader implements DeliveryRateReader {
  constructor(
    private readonly client: GoogleSheetsReadClient,
    private readonly config: GoogleSheetsReaderConfig,
  ) {}

  async listRoutes(): Promise<SheetRead<DeliveryRoute>> {
    const sheet = quoteSheetName(this.config.deliverySheetName ?? 'Delivery Rate')
    const result = await readRange(this.client, this.config.spreadsheetId, `${sheet}!A2:F`)
    if (!result.ok) return result
    const routes: DeliveryRoute[] = []
    for (const row of result.rows) {
      const mapped = mapDeliveryRouteRow(row)
      if (!mapped) return { ok: false, reason: 'invalid_response' }
      routes.push(mapped)
    }
    return { ok: true, rows: routes }
  }
}
