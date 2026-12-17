import type { DeliveryRoute } from './delivery'

function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

function numericCell(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = cellText(value).replace(/,/g, '')
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

/** Maps one row from Delivery Rate!A2:F: code, origin, destination, rate, currency, active. */
export function mapDeliveryRouteRow(values: unknown[]): DeliveryRoute | null {
  if (values.length < 6) return null
  const routeCode = cellText(values[0])
  const origin = cellText(values[1])
  const destination = cellText(values[2])
  const ratePerKg = numericCell(values[3])
  if (!routeCode || !origin || !destination || ratePerKg === null) return null
  return {
    routeCode,
    origin,
    destination,
    ratePerKg,
    currency: cellText(values[4]),
    active: cellText(values[5]),
  }
}
