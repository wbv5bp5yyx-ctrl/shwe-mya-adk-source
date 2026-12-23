import { Autonomous, configuration, secrets, z } from '@botpress/runtime'

export function createOrderDiagnosticTool(context: { messageSenderPsid: string; userTagPsid: string }) {
  return new Autonomous.Tool({
  name: 'readOnlyOrderDiagnostic',
  description: 'Run the Worker-protected read-only diagnostic for an existing Messenger order that has no staff-assigned Order ID yet. Uses the two exact Messenger PSID tags captured from the active runtime context; never accepts customer-supplied identity values. This tool never writes or sends messages.',
  input: z.object({
    phone: z.string().describe('Exact previously confirmed registered phone number.'),
    sku: z.string().regex(/^SM-\d{3}$/i),
    quantity: z.number().int().positive(),
    deliveryDate: z.string().min(1).describe('Exact previously confirmed preferred delivery date.'),
  }),
  output: z.object({
    status: z.enum(['matched', 'no_match', 'staff_review', 'failed']),
    headerCheck: z.any().optional(),
    psidCheck: z.any().optional(),
    orderSearch: z.any().optional(),
    reason: z.string().optional(),
  }),
  handler: async (input) => {
    const messageSenderPsid = context.messageSenderPsid
    const userTagPsid = context.userTagPsid
    const key = secrets.IMAGE_API_KEY
    const base = configuration.invoiceWorkerBaseUrl
    if (!key || !base) return { status: 'failed' as const, reason: 'diagnostic_endpoint_not_configured' }
    try {
      const response = await fetch(new URL('/botpress/secure', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-API-Key': key },
        body: JSON.stringify({ action: 'read_only_order_diagnostic', ...input, messageSenderPsid, userTagPsid }),
        signal: AbortSignal.timeout(30000),
      })
      const body = await response.json().catch(() => null) as {
        success?: boolean
        event?: string
        headerCheck?: { matches?: boolean; reason?: string }
        psidCheck?: { tagsMatch?: boolean; metaActivityVerified?: boolean; reason?: string }
        orderSearch?: {
          performed?: boolean
          matches?: Array<{
            orderId?: string; products?: string; quantity?: string; total?: string; currency?: string; status?: string
            createdAt?: string; preferredDeliveryDate?: string; preferredDeliveryTime?: string
          }>
          manualReviewRowNumbers?: number[]
        }
        reason?: string
      } | null
      if (!response.ok || !body) {
        return { status: 'failed' as const, reason: body?.reason || `diagnostic_http_${response.status}` }
      }
      if (body.success !== true || body.event !== 'read_only_order_diagnostic') {
        return { status: 'staff_review' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, reason: body.reason || 'diagnostic_not_confirmed' }
      }
      if (body.headerCheck?.matches !== true || body.psidCheck?.tagsMatch !== true ||
          body.psidCheck?.metaActivityVerified !== true || body.orderSearch?.performed !== true) {
        return { status: 'staff_review' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, reason: 'diagnostic_gate_incomplete' }
      }
      const rawMatches = body.orderSearch?.matches
      const manualRows = body.orderSearch?.manualReviewRowNumbers
      const safeMatches = Array.isArray(rawMatches) ? rawMatches.map((match: any) => ({
        orderId: String(match.orderId || ''),
        products: String(match.products || ''),
        quantity: String(match.quantity || ''),
        total: String(match.total || ''),
        currency: String(match.currency || ''),
        status: String(match.status || ''),
        createdAt: String(match.createdAt || ''),
        preferredDeliveryDate: String(match.preferredDeliveryDate || ''),
        preferredDeliveryTime: String(match.preferredDeliveryTime || ''),
      })) : []
      const safeOrderSearch = { performed: true, matchCount: safeMatches.length, matches: safeMatches }
      if (Array.isArray(manualRows) && manualRows.length > 0) {
        return { status: 'staff_review' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, orderSearch: safeOrderSearch, reason: 'manual_review_rows_present' }
      }
      if (safeMatches.length === 1) {
        return { status: 'matched' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, orderSearch: safeOrderSearch }
      }
      if (safeMatches.length === 0) {
        return { status: 'no_match' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, orderSearch: safeOrderSearch }
      }
      return { status: 'staff_review' as const, headerCheck: body.headerCheck, psidCheck: body.psidCheck, orderSearch: safeOrderSearch }
    } catch {
      // A timeout is not evidence that the read completed. Do not retry automatically.
      return { status: 'failed' as const, reason: 'diagnostic_result_unknown_do_not_retry' }
    }
  },
  })
}
