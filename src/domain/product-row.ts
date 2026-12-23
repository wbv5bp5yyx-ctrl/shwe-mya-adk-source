import type { ProductRow } from './catalog'

function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value).trim().replace(/,/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Maps one data row from Products!A2:M.
 * A SKU, B name, C description, D category, E variant,
 * F retail, G wholesale (staff only), H promotion, I stock,
 * J image URL, K weight kg, L currency, M expiry date.
 */
export function mapProductRow(values: unknown[], rowNumber?: number): ProductRow | null {
  if (values.length < 12) return null

  const sku = cellText(values[0])
  const name = cellText(values[1])
  if (!sku || !name) return null

  return {
    sku,
    name,
    description: cellText(values[2]),
    category: cellText(values[3]),
    variant: cellText(values[4]),
    retailPrice: optionalNumber(values[5]),
    wholesalePrice: optionalNumber(values[6]),
    promotion: cellText(values[7]),
    stock: values[8],
    imageUrl: cellText(values[9]),
    weightKg: optionalNumber(values[10]),
    currency: cellText(values[11]),
    expiryDate: cellText(values[12]),
    rowNumber,
  }
}
