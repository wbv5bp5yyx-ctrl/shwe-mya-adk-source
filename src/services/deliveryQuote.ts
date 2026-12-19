import type { BasketLine, BasketTotal } from '../domain/checkout'
import { calculateBasket } from '../domain/checkout'
import { quoteDelivery, type DeliveryQuote } from '../domain/delivery'
import type { SheetRead } from '../domain/product-search'
import type { DeliveryRateReader } from '../ports/deliveryRates'

export type CheckoutQuote =
  | { status: 'quoted'; basket: BasketTotal; route: Extract<DeliveryQuote, { status: 'quoted' }> }
  | { status: 'redirect'; destination: 'S_AND_M_STORE' }
  | { status: 'staff_check'; reason: string }

/** Reads the Delivery Rate source exactly once per quote attempt. */
export async function quoteBasketWithDelivery(input: {
  reader: DeliveryRateReader
  origin: string
  destination: string
  lines: BasketLine[]
  demoRateConfirmed: boolean
}): Promise<CheckoutQuote> {
  if (/myanmar/i.test(input.origin) && /japan/i.test(input.destination)) {
    return { status: 'redirect', destination: 'S_AND_M_STORE' }
  }
  const read: SheetRead<import('../domain/delivery').DeliveryRoute> = await input.reader.listRoutes()
  if (!read.ok) return { status: 'staff_check', reason: `delivery_rate_${read.reason}` }
  const totalWeightKg = input.lines.reduce((sum, line) => sum + line.quantity * line.unitWeightKg, 0)
  const route = quoteDelivery({
    origin: input.origin,
    destination: input.destination,
    totalWeightKg,
    routeRows: read.rows,
    demoRateConfirmed: input.demoRateConfirmed,
  })
  if (route.status !== 'quoted') {
    return route.status === 'redirect' ? route : { status: 'staff_check', reason: route.reason }
  }
  try {
    const basket = calculateBasket(input.lines, route.ratePerKg, route.currency)
    return { status: 'quoted', basket, route }
  } catch {
    return { status: 'staff_check', reason: 'basket_or_currency_validation_failed' }
  }
}
