import { Autonomous, configuration, secrets, z } from '@botpress/runtime'

export function createProductImageTool(messengerPsid: string) {
  return new Autonomous.Tool({
  name: 'sendProductImageToMessenger',
  description: 'Send the exact matched product image to the current Messenger customer. Call only after one SKU is resolved and a valid current Messenger sender ID is available. Never expose Drive URLs or retry an uncertain send.',
  input: z.object({
    sku: z.string().regex(/^SM-\d{3}$/i).describe('Exact SKU from the freshly read Products row.'),
    psid: z.string().regex(/^\d{5,30}$/).describe('Current Messenger user ID from the active conversation; never guess or substitute another identifier.'),
  }),
  output: z.object({
    success: z.boolean(),
    status: z.enum(['sent', 'already_sent', 'failed', 'unknown', 'not_configured']),
    retryAllowed: z.boolean(),
  }),
  handler: async ({ sku }) => {
    const psid = messengerPsid.trim()
    if (!/^\\d{5,30}$/.test(psid)) return { success: false, status: 'not_configured' as const, retryAllowed: false }
    const key = secrets.IMAGE_API_KEY
    const base = configuration.invoiceWorkerBaseUrl
    if (!key || !base) {
      return { success: false, status: 'not_configured' as const, retryAllowed: false }
    }
    try {
      const response = await fetch(new URL('/send-product-image', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-API-Key': key,
        },
        body: JSON.stringify({ action: 'send_product_image', sku, psid }),
        signal: AbortSignal.timeout(25000),
      })
      const body = await response.json().catch(() => null) as {
        success?: boolean
        status?: string
        alreadySent?: boolean
      } | null
      if (response.ok && body?.success === true &&
          (body.status === 'sent' || body.alreadySent === true)) {
        return {
          success: true,
          status: body.alreadySent ? 'already_sent' as const : 'sent' as const,
          retryAllowed: false,
        }
      }
      return { success: false, status: 'failed' as const, retryAllowed: false }
    } catch {
      // Do not retry: the remote send may have completed before a timeout.
      return { success: false, status: 'unknown' as const, retryAllowed: false }
    }
  },
  })
}
