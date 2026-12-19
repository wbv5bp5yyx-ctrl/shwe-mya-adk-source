import type { Currency } from './catalog'

export interface OrderSnapshotLine {
  sku: string
  productName: string
  description: string
  variant: string
  quantity: number
  unitPrice: number
  currency: Currency
  unitWeightKg: number
  expiryDate: string
  sale: boolean
}

export interface OrderSnapshotV1 {
  version: 1
  capturedAt: string
  lines: OrderSnapshotLine[]
  currency: Currency
  goodsSubtotal: number
  totalWeightKg: number
  billableWeightKg: number
  deliveryRoute: { origin: string; destination: string; routeCode: string }
  deliveryRatePerKg: number
  deliveryFee: number
  total: number
}

export type SnapshotResult =
  | { ok: true; json: string; snapshot: OrderSnapshotV1 }
  | { ok: false; reason: string }

/** Captures all customer-agreed values so invoices never depend on today's catalog. */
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
  if (input.lines.some(line =>
    !line.sku.trim() || !line.productName.trim() ||
    !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
    !Number.isFinite(line.unitPrice) || line.unitPrice <= 0 ||
    !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0 ||
    typeof line.sale !== 'boolean' || line.currency !== currency
  )) return { ok: false, reason: 'snapshot_line_invalid' }

  const goodsSubtotal = input.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  const totalWeightKg = input.lines.reduce((sum, line) => sum + line.quantity * line.unitWeightKg, 0)
  const billableWeightKg = Math.ceil(totalWeightKg)
  const freeDelivery = currency === '¥' && input.lines.every(line => !line.sale) && goodsSubtotal >= 8000
  const expectedDeliveryFee = freeDelivery ? 0 : billableWeightKg * input.deliveryRatePerKg
  if (Math.abs(expectedDeliveryFee - input.deliveryFee) > 0.000001) {
    return { ok: false, reason: 'delivery_fee_mismatch' }
  }
  const snapshot: OrderSnapshotV1 = {
    version: 1,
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

/** Strictly parses and recomputes the immutable JSON stored in Orders column T. */
export function parseOrderSnapshot(json: string): OrderSnapshotV1 | null {
  try {
    const value = JSON.parse(json) as Partial<OrderSnapshotV1>
    if (value.version !== 1 || !Array.isArray(value.lines) || value.lines.length === 0 ||
        (value.currency !== 'Ks' && value.currency !== '¥') ||
        typeof value.goodsSubtotal !== 'number' || !Number.isFinite(value.goodsSubtotal) ||
        typeof value.totalWeightKg !== 'number' || !Number.isFinite(value.totalWeightKg) ||
        typeof value.deliveryFee !== 'number' || !Number.isFinite(value.deliveryFee) ||
        typeof value.deliveryRatePerKg !== 'number' || !Number.isFinite(value.deliveryRatePerKg) || value.deliveryRatePerKg <= 0 ||
        typeof value.billableWeightKg !== 'number' || !Number.isFinite(value.billableWeightKg) ||
        typeof value.total !== 'number' || !Number.isFinite(value.total) ||
        !value.deliveryRoute || typeof value.deliveryRoute.origin !== 'string' ||
        typeof value.deliveryRoute.destination !== 'string' || !value.deliveryRoute.destination.trim() ||
        typeof value.deliveryRoute.routeCode !== 'string' || !value.deliveryRoute.routeCode.trim() ||
        !value.deliveryRoute.origin.trim() || typeof value.capturedAt !== 'string' || !value.capturedAt.trim()) return null
    if (value.lines.some(line => !line || typeof line.sku !== 'string' || !line.sku.trim() ||
        typeof line.productName !== 'string' || !line.productName.trim() ||
        !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
        !Number.isFinite(line.unitPrice) || line.unitPrice <= 0 ||
        !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0 ||
        (line.currency !== 'Ks' && line.currency !== '¥') || line.currency !== value.currency ||
        typeof line.sale !== 'boolean')) return null
    const subtotal = value.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
    const weight = value.lines.reduce((sum, line) => sum + line.quantity * line.unitWeightKg, 0)
    const billable = Math.ceil(weight)
    const free = value.currency === '¥' && value.lines.every(line => !line.sale) && subtotal >= 8000
    const fee = free ? 0 : billable * value.deliveryRatePerKg
    if (Math.abs(subtotal - value.goodsSubtotal) > 0.000001 ||
        Math.abs(weight - value.totalWeightKg) > 0.000001 ||
        billable !== value.billableWeightKg ||
        Math.abs(fee - value.deliveryFee) > 0.000001 ||
        Math.abs(subtotal + fee - value.total) > 0.000001) return null
    return value as OrderSnapshotV1
  } catch {
    return null
  }
}
