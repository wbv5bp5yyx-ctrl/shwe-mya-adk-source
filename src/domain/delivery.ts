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
  demoRateConfirmed: boolean
}): DeliveryQuote {
  const { origin, destination, totalWeightKg, routeRows, demoRateConfirmed } = input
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

  const isKnownDemoRoute = /japan/i.test(origin) && /yangon/i.test(destination)
  if (isKnownDemoRoute && !demoRateConfirmed) {
    return { status: 'staff_check', reason: 'demo_rate_not_approved' }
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
