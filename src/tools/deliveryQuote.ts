import { Autonomous, z } from '@botpress/runtime'

export default new Autonomous.Tool({
  name: 'quoteVerifiedDelivery',
  description: 'Japan domestic delivery only. Delivery fee is set by staff packing-size selection after the order is placed; never quote a per-kilogram or international fee. This bot does not handle international delivery.',
  input: z.object({
    deliveryMode: z.enum(['JP_DOMESTIC_SIZE']).describe('Japan domestic packing mode only.'),
    lines: z.array(z.object({
      sku: z.string().regex(/^SM-\d{3}$/i),
      quantity: z.number().int().positive(),
    })).min(1).max(100),
  }),
  output: z.object({
    status: z.string(),
    reason: z.string().optional(),
  }),
  handler: async () => ({ status: 'staff_packing_required' }),
})
