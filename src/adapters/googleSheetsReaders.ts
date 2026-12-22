import type { DeliveryRoute } from '../domain/delivery'
import { mapDeliveryRouteRow } from '../domain/delivery-row'
import type { ProductRow } from '../domain/catalog'
import { mapProductRow } from '../domain/product-row'
import type { SheetRead } from '../domain/product-search'
import type { ProductCatalogReader } from '../ports/productCatalog'
import type { DeliveryRateReader } from '../ports/deliveryRates'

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
  if (Array.isArray(result)) return result.every(Array.isArray) ? result as unknown[][] : null
  if (!result || typeof result !== 'object') return null
  const record = result as Record<string, unknown>
  for (const candidate of [record.values, record.data]) {
    if (Array.isArray(candidate) && candidate.every(Array.isArray)) return candidate as unknown[][]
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

function readFailure(error: unknown): 'timeout' | 'permission' | 'unavailable' {
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (message.includes('permission') || message.includes('forbidden') || message.includes('unauthorized')) return 'permission'
  if (message.includes('timeout') || message.includes('timed out')) return 'timeout'
  return 'unavailable'
}

function blankProductCandidate(values: unknown[], rowNumber: number): ProductRow | null {
  if (values.length < 4) return null
  const cell = (value: unknown) => value === null || value === undefined ? '' : String(value).trim()
  const name = cell(values[0])
  if (!name) return null
  return {
    sku: '',
    name,
    description: cell(values[1]),
    category: cell(values[2]),
    variant: cell(values[3]),
    retailPrice: null,
    wholesalePrice: null,
    promotion: '',
    stock: null,
    imageUrl: '',
    weightKg: null,
    currency: '',
    expiryDate: '',
    rowNumber,
  }
}

async function scanProductColumn(
  client: GoogleSheetsReadClient,
  config: GoogleSheetsReaderConfig,
  column: 'A' | 'B' | 'D',
  query: string,
  exact: boolean,
): Promise<{ ok: true; rowNumbers: number[] } | { ok: false; reason: 'timeout' | 'permission' | 'unavailable' | 'invalid_response' }> {
  const term = query.trim().toLocaleLowerCase()
  if (!term) return { ok: false, reason: 'invalid_response' }
  const sheet = quoteSheetName(config.productsSheetName ?? 'Products')
  const rowNumbers: number[] = []
  let emptyChunks = 0

  for (let start = 2; start <= 1000 && emptyChunks < 2; start += 40) {
    const end = Math.min(start + 39, 1000)
    const expectedRows = end - start + 1
    let raw: unknown
    try {
      raw = await client.getValues({
        spreadsheetId: config.spreadsheetId,
        range: `${sheet}!${column}${start}:${column}${end}`,
        majorDimension: 'ROWS',
      })
    } catch (error) {
      return { ok: false, reason: readFailure(error) }
    }
    const values = normalizeValues(raw)
    if (!values || values.length > expectedRows) return { ok: false, reason: 'invalid_response' }
    const padded = Array.from({ length: expectedRows }, (_, index) => values[index]?.[0] ?? '')
    const nonEmpty = padded.some(value => String(value ?? '').trim() !== '')
    emptyChunks = nonEmpty ? 0 : emptyChunks + 1

    padded.forEach((value, index) => {
      const candidate = String(value ?? '').trim()
      const matches = exact
        ? candidate === query.trim()
        : candidate.toLocaleLowerCase().includes(term)
      if (candidate && matches) rowNumbers.push(start + index)
    })
  }
  return { ok: true, rowNumbers }
}

async function readMatchedProductRows(
  client: GoogleSheetsReadClient,
  config: GoogleSheetsReaderConfig,
  rowNumbers: number[],
  candidateOnly: boolean,
): Promise<SheetRead<ProductRow>> {
  const sheet = quoteSheetName(config.productsSheetName ?? 'Products')
  const rows: ProductRow[] = []
  for (const rowNumber of rowNumbers) {
    let raw: unknown
    try {
      raw = await client.getValues({
        spreadsheetId: config.spreadsheetId,
        range: candidateOnly
          ? `${sheet}!B${rowNumber}:E${rowNumber}`
          : `${sheet}!A${rowNumber}:M${rowNumber}`,
        majorDimension: 'ROWS',
      })
    } catch (error) {
      return { ok: false, reason: readFailure(error) }
    }
    const values = normalizeValues(raw)
    if (!values || values.length !== 1) return { ok: false, reason: 'invalid_response' }
    const mapped = candidateOnly
      ? blankProductCandidate(values[0], rowNumber)
      : mapProductRow(values[0], rowNumber)
    if (!mapped) return { ok: false, reason: 'invalid_response' }
    rows.push(mapped)
  }
  return { ok: true, rows }
}

/** Read-only Product catalog using the Production 40-row scan and two-empty-chunk stop rule. */
export class GoogleSheetsProductCatalogReader implements ProductCatalogReader {
  constructor(
    private readonly client: GoogleSheetsReadClient,
    private readonly config: GoogleSheetsReaderConfig,
  ) {}

  private async search(column: 'B' | 'D', query: string): Promise<SheetRead<ProductRow>> {
    const scanned = await scanProductColumn(this.client, this.config, column, query, false)
    if (!scanned.ok) return scanned
    return readMatchedProductRows(this.client, this.config, scanned.rowNumbers, scanned.rowNumbers.length > 1)
  }

  async findByProductNameContains(query: string): Promise<SheetRead<ProductRow>> {
    return this.search('B', query)
  }

  async findByCategoryContains(query: string): Promise<SheetRead<ProductRow>> {
    return this.search('D', query)
  }

  async findByExactSku(sku: string): Promise<SheetRead<ProductRow>> {
    const scanned = await scanProductColumn(this.client, this.config, 'A', sku, true)
    if (!scanned.ok) return scanned
    return readMatchedProductRows(this.client, this.config, scanned.rowNumbers, false)
  }

  async findByRowNumber(rowNumber: number): Promise<SheetRead<ProductRow>> {
    if (!Number.isSafeInteger(rowNumber) || rowNumber < 2 || rowNumber > 1000) {
      return { ok: false, reason: 'invalid_response' }
    }
    return readMatchedProductRows(this.client, this.config, [rowNumber], false)
  }
}

/** Read-only DeliveryRateReader; one A:F read per quote attempt. */
export class GoogleSheetsDeliveryRateReader implements DeliveryRateReader {
  constructor(
    private readonly client: GoogleSheetsReadClient,
    private readonly config: GoogleSheetsReaderConfig,
  ) {}

  async listRoutes(): Promise<SheetRead<DeliveryRoute>> {
    const sheet = quoteSheetName(this.config.deliverySheetName ?? 'Delivery Rate')
    let raw: unknown
    try {
      raw = await this.client.getValues({
        spreadsheetId: this.config.spreadsheetId,
        range: `${sheet}!A2:F`,
        majorDimension: 'ROWS',
      })
    } catch (error) {
      return { ok: false, reason: readFailure(error) }
    }
    const values = normalizeValues(raw)
    if (!values) return { ok: false, reason: 'invalid_response' }
    const routes: DeliveryRoute[] = []
    for (const row of values) {
      if (row.every(value => value === null || value === undefined || String(value).trim() === '')) continue
      const mapped = mapDeliveryRouteRow(row)
      if (!mapped) return { ok: false, reason: 'invalid_response' }
      routes.push(mapped)
    }
    return { ok: true, rows: routes }
  }
}
