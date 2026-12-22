import { Autonomous, configuration, z } from '@botpress/runtime'
import { createBotpressGoogleSheetsReaders } from '../adapters/botpressGoogleSheets'
import { lookupDeliveryRate } from '../domain/delivery'

export default new Autonomous.Tool({
  name: 'lookupDeliveryRate',
  description: 'Look up exactly one active Japan-to-Myanmar route rate from the Production Delivery Rate A:F sheet. Use for route-only inquiries without a product basket. Never estimate, convert currencies, or calculate a delivery fee without verified product weights and quantities. Japan domestic requires staff packing selection; Myanmar-to-Japan is redirected to S & M Store.',
  input: z.object({
    origin: z.string().min(1),
    destination: z.string().min(1),
  }),
  output: z.object({
    status: z.enum(['matched', 'staff_check', 'redirect', 'staff_packing_required']),
    origin: z.string().optional(),
    destination: z.string().optional(),
    routeCode: z.string().optional(),
    ratePerKg: z.number().optional(),
    currency: z.enum(['Ks', '¥']).optional(),
    reason: z.string().optional(),
  }),
  handler: async ({ origin, destination }) => {
    const reader = createBotpressGoogleSheetsReaders({
      spreadsheetId: configuration.productSpreadsheetId,
      productsSheetName: 'Products',
      deliverySheetName: 'Delivery Rate',
    }).deliveryRates
    const read = await reader.listRoutes()
    if (!read.ok) return { status: 'staff_check' as const, reason: `delivery_rate_${read.reason}` }
    return lookupDeliveryRate({ origin, destination, routeRows: read.rows })
  },
})
