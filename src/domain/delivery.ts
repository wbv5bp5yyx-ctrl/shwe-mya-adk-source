import type { Currency } from './catalog'

export interface DeliveryRoute {
  routeCode?: string
  origin: string
  destination: string
  ratePerKg: number
  currency: string
  active: string
}

export type DeliveryQuote =
  | { status: 'quoted'; routeCode: string; billableWeightKg: number; ratePerKg: number; currency: Currency; fee: number; demo: false }
  | { status: 'staff_check'; reason: string }
  | { status: 'redirect'; destination: 'S_AND_M_STORE' }

export function quoteDelivery(input: {
  origin: string
  destination: string
  totalWeightKg: number
  routeRows: DeliveryRoute[]
  demoRateConfirmed?: boolean
}): DeliveryQuote {
  const { origin, destination, totalWeightKg, routeRows } = input
  if (/myanmar/i.test(origin) && /japan/i.test(destination)) {
    return { status: 'redirect', destination: 'S_AND_M_STORE' }
  }
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) {
    return { status: 'staff_check', reason: 'invalid_weight' }
  }

  const matches = routeRows.filter(
    route => route.origin === origin && route.destination === destination && route.active === 'Yes',
  )
  if (matches.length !== 1) {
    return { status: 'staff_check', reason: matches.length === 0 ? 'route_missing' : 'duplicate_active_routes' }
  }

  const route = matches[0]
  if (!route.routeCode?.trim() || !Number.isFinite(route.ratePerKg) || route.ratePerKg <= 0 ||
      (route.currency !== 'Ks' && route.currency !== '¥')) {
    return { status: 'staff_check', reason: 'invalid_rate_or_currency' }
  }

  const billableWeightKg = Math.ceil(totalWeightKg)
  return {
    status: 'quoted',
    routeCode: route.routeCode,
    billableWeightKg,
    ratePerKg: route.ratePerKg,
    currency: route.currency,
    fee: billableWeightKg * route.ratePerKg,
    demo: false,
  }
}


export type DeliveryRateLookup =
  | { status: 'matched'; routeCode: string; origin: string; destination: string; ratePerKg: number; currency: Currency }
  | { status: 'staff_check'; reason: string }
  | { status: 'redirect'; destination: 'S_AND_M_STORE' }
  | { status: 'staff_packing_required' }

/** Route-only inquiry. Reads one A:F table snapshot and never calculates a fee without verified weight. */
export function lookupDeliveryRate(input: {
  origin: string
  destination: string
  routeRows: DeliveryRoute[]
}): DeliveryRateLookup {
  const origin = input.origin.trim()
  const destination = input.destination.trim()
  if (!origin || !destination) return { status: 'staff_check', reason: 'route_missing' }
  if (/myanmar|မြန်မာ/i.test(origin) && /japan|ဂျပန်|日本/i.test(destination)) {
    return { status: 'redirect', destination: 'S_AND_M_STORE' }
  }
  if (/japan|ဂျပန်|日本/i.test(origin) && /japan|ဂျပန်|日本/i.test(destination)) {
    return { status: 'staff_packing_required' }
  }
  const matches = input.routeRows.filter(route =>
    route.origin.trim() === origin && route.destination.trim() === destination && route.active.trim() === 'Yes',
  )
  if (matches.length !== 1) {
    return { status: 'staff_check', reason: matches.length === 0 ? 'route_missing' : 'duplicate_active_routes' }
  }
  const route = matches[0]
  if (!route.routeCode?.trim() || !Number.isFinite(route.ratePerKg) || route.ratePerKg <= 0 ||
      (route.currency !== 'Ks' && route.currency !== '¥')) {
    return { status: 'staff_check', reason: 'invalid_rate_or_currency' }
  }
  return {
    status: 'matched',
    routeCode: route.routeCode,
    origin: route.origin,
    destination: route.destination,
    ratePerKg: route.ratePerKg,
    currency: route.currency,
  }
}
