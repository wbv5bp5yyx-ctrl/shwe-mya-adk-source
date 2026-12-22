import type { Currency } from './catalog'

export interface OrderSnapshotLine {
  sku: string
  productName: string
  description?: string
  variant: string
  quantity: number
  unitPrice: number
  currency: Currency
  unitWeightKg: number
  expiryDate: string
  sale: boolean
  priceSource?: 'retail_price' | 'staff_confirmed_sale'
}

interface OrderSnapshotBase {
  capturedAt: string
  lines: OrderSnapshotLine[]
  currency: Currency
  goodsSubtotal: number
  totalWeightKg: number
  billableWeightKg: number
  deliveryFee: number
  total: number
}

export interface OrderSnapshotV1 extends OrderSnapshotBase {
  version: 1
  deliveryMode: 'JP_MYANMAR_PER_KG'
  deliveryRoute: { origin: string; destination: string; routeCode: string }
  deliveryRatePerKg: number
}

export interface OrderSnapshotV2 extends OrderSnapshotBase {
  version: 2
  deliveryMode: 'JP_DOMESTIC_SIZE'
  destinationPrefecture: string
  destinationCity: string
  deliveryRoute: {
    origin: string
    destination: string
    destinationCity: string
    routeCode: string
  }
  packingType: string
  baseDeliveryFee?: number
  freeDelivery?: boolean
  packingSelectedAt?: string
}

export type OrderSnapshot = OrderSnapshotV1 | OrderSnapshotV2

export type SnapshotResult =
  | { ok: true; json: string; snapshot: OrderSnapshotV1 }
  | { ok: false; reason: string }

/** Captures the immutable Japan-to-Myanmar per-kilogram order snapshot. */
export function createOrderSnapshot(input: {
  capturedAt: string
  lines: OrderSnapshotLine[]
  deliveryRoute: OrderSnapshotV1['deliveryRoute']
  deliveryRatePerKg: number
  deliveryFee: number
}): SnapshotResult {
  if (!input.capturedAt.trim() || !input.deliveryRoute.origin.trim() ||
      !input.deliveryRoute.destination.trim() || !input.deliveryRoute.routeCode.trim()) {
    return { ok: false, reason: 'snapshot_metadata_missing' }
  }
  if (!input.lines.length || !Number.isFinite(input.deliveryRatePerKg) ||
      input.deliveryRatePerKg <= 0 || !Number.isFinite(input.deliveryFee) || input.deliveryFee < 0) {
    return { ok: false, reason: 'snapshot_totals_invalid' }
  }
  const currency = input.lines[0].currency
  if (currency !== 'Ks' && currency !== '¥') return { ok: false, reason: 'snapshot_currency_invalid' }
  if (!validLines(input.lines, currency)) return { ok: false, reason: 'snapshot_line_invalid' }

  const goodsSubtotal = subtotal(input.lines)
  const totalWeightKg = weight(input.lines)
  const billableWeightKg = Math.ceil(totalWeightKg)
  const freeDelivery = currency === '¥' && input.lines.every(line => !line.sale) && goodsSubtotal >= 8000
  const expectedDeliveryFee = freeDelivery ? 0 : billableWeightKg * input.deliveryRatePerKg
  if (Math.abs(expectedDeliveryFee - input.deliveryFee) > 0.000001) {
    return { ok: false, reason: 'delivery_fee_mismatch' }
  }
  const snapshot: OrderSnapshotV1 = {
    version: 1,
    deliveryMode: 'JP_MYANMAR_PER_KG',
    capturedAt: input.capturedAt,
    lines: input.lines.map(line => ({ ...line })),
    currency,
    goodsSubtotal,
    totalWeightKg,
    billableWeightKg,
    deliveryRoute: { ...input.deliveryRoute },
    deliveryRatePerKg: input.deliveryRatePerKg,
    deliveryFee: input.deliveryFee,
    total: goodsSubtotal + input.deliveryFee,
  }
  return { ok: true, snapshot, json: JSON.stringify(snapshot) }
}

/** Captures a domestic Japan order before staff selects packing and delivery fee. */
export function createDomesticOrderSnapshot(input: {
  capturedAt: string
  lines: OrderSnapshotLine[]
  destinationPrefecture: string
  destinationCity: string
}): { ok: true; json: string; snapshot: OrderSnapshotV2 } | { ok: false; reason: string } {
  const prefecture = input.destinationPrefecture.trim()
  const city = input.destinationCity.trim()
  if (!input.capturedAt.trim() || !prefecture || !city || !input.lines.length) {
    return { ok: false, reason: 'domestic_snapshot_metadata_missing' }
  }
  const currency = input.lines[0].currency
  if ((currency !== 'Ks' && currency !== '¥') || !validLines(input.lines, currency)) {
    return { ok: false, reason: 'domestic_snapshot_line_invalid' }
  }
  const goodsSubtotal = subtotal(input.lines)
  const totalWeightKg = weight(input.lines)
  const snapshot: OrderSnapshotV2 = {
    version: 2,
    deliveryMode: 'JP_DOMESTIC_SIZE',
    capturedAt: input.capturedAt,
    lines: input.lines.map(line => ({ ...line })),
    currency,
    goodsSubtotal,
    totalWeightKg,
    billableWeightKg: Math.ceil(totalWeightKg),
    deliveryRoute: {
      origin: 'PENDING_STAFF_SELECTION',
      destination: prefecture,
      destinationCity: city,
      routeCode: 'JP-DOMESTIC-SIZE-PENDING',
    },
    destinationPrefecture: prefecture,
    destinationCity: city,
    packingType: '',
    deliveryFee: 0,
    total: goodsSubtotal,
  }
  return { ok: true, snapshot, json: JSON.stringify(snapshot) }
}

function validLines(lines: OrderSnapshotLine[], currency: Currency): boolean {
  return lines.length > 0 && lines.every(line =>
    !!line.sku.trim() && !!line.productName.trim() &&
    Number.isSafeInteger(line.quantity) && line.quantity > 0 &&
    Number.isFinite(line.unitPrice) && line.unitPrice > 0 &&
    Number.isFinite(line.unitWeightKg) && line.unitWeightKg > 0 &&
    typeof line.sale === 'boolean' && line.currency === currency
  )
}

function subtotal(lines: OrderSnapshotLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
}

function weight(lines: OrderSnapshotLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitWeightKg, 0)
}

/** Strictly parses and recomputes either supported immutable snapshot version. */
export function parseOrderSnapshot(json: string): OrderSnapshot | null {
  try {
    const value = JSON.parse(json) as Record<string, unknown>
    if (!Array.isArray(value.lines) || value.lines.length === 0 ||
        (value.currency !== 'Ks' && value.currency !== '¥') ||
        typeof value.goodsSubtotal !== 'number' || !Number.isFinite(value.goodsSubtotal) ||
        typeof value.totalWeightKg !== 'number' || !Number.isFinite(value.totalWeightKg) ||
        typeof value.billableWeightKg !== 'number' || !Number.isFinite(value.billableWeightKg) ||
        typeof value.deliveryFee !== 'number' || !Number.isFinite(value.deliveryFee) || value.deliveryFee < 0 ||
        typeof value.total !== 'number' || !Number.isFinite(value.total) ||
        typeof value.capturedAt !== 'string' || !value.capturedAt.trim()) return null

    const lines = value.lines as OrderSnapshotLine[]
    const currency = value.currency as Currency
    if (!validLines(lines, currency)) return null
    const computedSubtotal = subtotal(lines)
    const computedWeight = weight(lines)
    if (Math.abs(computedSubtotal - value.goodsSubtotal) > 0.000001 ||
        Math.abs(computedWeight - value.totalWeightKg) > 0.000001 ||
        Math.ceil(computedWeight) !== value.billableWeightKg) return null

    if (value.version === 1 && value.deliveryMode === 'JP_MYANMAR_PER_KG') {
      if (typeof value.deliveryRatePerKg !== 'number' || !Number.isFinite(value.deliveryRatePerKg) ||
          value.deliveryRatePerKg <= 0 || !value.deliveryRoute ||
          typeof value.deliveryRoute.origin !== 'string' || !value.deliveryRoute.origin.trim() ||
          typeof value.deliveryRoute.destination !== 'string' || !value.deliveryRoute.destination.trim() ||
          typeof value.deliveryRoute.routeCode !== 'string' || !value.deliveryRoute.routeCode.trim()) return null
      const free = currency === '¥' && lines.every(line => !line.sale) && computedSubtotal >= 8000
      const expectedFee = free ? 0 : Number(value.billableWeightKg) * Number(value.deliveryRatePerKg)
      if (Math.abs(expectedFee - Number(value.deliveryFee)) > 0.000001 ||
          Math.abs(computedSubtotal + expectedFee - Number(value.total)) > 0.000001) return null
      return value as unknown as OrderSnapshotV1
    }

    if (value.version === 2 && value.deliveryMode === 'JP_DOMESTIC_SIZE') {
      const route = value.deliveryRoute as OrderSnapshotV2['deliveryRoute'] | undefined
      if (typeof value.destinationPrefecture !== 'string' || !value.destinationPrefecture.trim() ||
          typeof value.destinationCity !== 'string' || !value.destinationCity.trim() ||
          !route || typeof route.origin !== 'string' || !route.origin.trim() ||
          typeof route.destination !== 'string' || route.destination !== value.destinationPrefecture ||
          typeof route.destinationCity !== 'string' || route.destinationCity !== value.destinationCity ||
          typeof route.routeCode !== 'string' || !route.routeCode.trim() ||
          typeof value.packingType !== 'string') return null

      const packingSelected = value.packingType.trim().length > 0
      if (!packingSelected) {
        if (route.origin !== 'PENDING_STAFF_SELECTION' ||
            route.routeCode !== 'JP-DOMESTIC-SIZE-PENDING' ||
            value.deliveryFee !== 0 || Math.abs(value.total - computedSubtotal) > 0.000001) return null
      } else {
        if (!Number.isFinite(value.baseDeliveryFee) || Number(value.baseDeliveryFee) <= 0 ||
            typeof value.freeDelivery !== 'boolean' ||
            typeof value.packingSelectedAt !== 'string' || !value.packingSelectedAt.trim() ||
            route.origin === 'PENDING_STAFF_SELECTION' ||
            route.routeCode !== 'JP-DOMESTIC-SIZE') return null
        const freeAllowed = value.currency === '¥' && lines.every(line => !line.sale) && computedSubtotal >= 8000
        if (value.freeDelivery && !freeAllowed) return null
        if (lines.some(line => line.sale ? line.priceSource !== 'staff_confirmed_sale' : line.priceSource !== 'retail_price')) return null
        if (lines.some(line => line.sale ? line.priceSource !== 'staff_confirmed_sale' : line.priceSource !== 'retail_price')) return null
        const expectedFee = value.freeDelivery ? 0 : Number(value.baseDeliveryFee)
        if (Math.abs(expectedFee - value.deliveryFee) > 0.000001 ||
            Math.abs(computedSubtotal + expectedFee - value.total) > 0.000001) return null
      }
      return value as unknown as OrderSnapshotV2
    }
    return null
  } catch {
    return null
  }
}
