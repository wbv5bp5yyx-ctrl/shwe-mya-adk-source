import { Autonomous, configuration, secrets, z } from '@botpress/runtime'

export default new Autonomous.Tool({
  name: 'readOnlyOrderDiagnostic',
  description: 'Run the Worker-protected read-only diagnostic for an existing Messenger order that has no staff-assigned Order ID yet. Pass the exact two current Messenger PSID event tags separately; never substitute or guess either value. This tool never writes or sends messages.',
  input: z.object({
    messageSenderPsid: z.string().describe('Exact current @event.tags.message messenger:senderId value, or empty if absent.'),
    userTagPsid: z.string().describe('Exact current @event.tags.user messenger:id value, or empty if absent.'),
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
    const key = secrets.BOTPRESS_IMAGE_API_KEY
    const base = configuration.invoiceWorkerBaseUrl
    if (!key || !base) return { status: 'failed' as const, reason: 'diagnostic_endpoint_not_configured' }
    try {
      const response = await fetch(new URL('/botpress/secure', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-API-Key': key },
        body: JSON.stringify({ action: 'read_only_order_diagnostic', ...input }),
        signal: AbortSignal.timeout(30000),
      })
      const body = await response.json().catch(() => null) as {
        success?: boolean
        event?: string
        headerCheck?: unknown
        psidCheck?: unknown
        orderSearch?: { matches?: unknown[]; status?: string }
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
