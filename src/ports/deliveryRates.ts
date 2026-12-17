import type { DeliveryRoute } from '../domain/delivery'
import type { SheetRead } from '../domain/product-search'

/** Read-only contract for the approved Delivery Rate sheet, columns A:F. */
export interface DeliveryRateReader {
  listRoutes(): Promise<SheetRead<DeliveryRoute>>
}
