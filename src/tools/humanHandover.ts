import { Autonomous, configuration, secrets, z } from '@botpress/runtime'

export default new Autonomous.Tool({
  name: 'notifyHumanHandover',
  description: 'Send exactly one fixed Telegram staff alert for a distinct human-handover event. Never include customer, order, payment, screenshot or other personal data. Do not retry if the result is uncertain.',
  input: z.object({
    event: z.literal('human_handover').describe('Must be the fixed event human_handover.'),
  }),
  output: z.object({
    success: z.boolean(),
    status: z.enum(['sent', 'not_configured', 'failed', 'unknown']),
    retryAllowed: z.boolean(),
  }),
  handler: async ({ event }) => {
    const endpoint = configuration.appsScriptWebAppUrl
    const key = secrets.HANDOVER_WEBHOOK_SECRET
    if (!endpoint || !key) {
      return { success: false, status: 'not_configured' as const, retryAllowed: false }
    }
    const url = new URL(endpoint)
    url.searchParams.set('X-Api-Key', key)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event }),
        signal: AbortSignal.timeout(20000),
      })
      const body = await response.json().catch(() => null) as { success?: boolean; event?: string } | null
      if (response.ok && body?.success === true && body.event === 'human_handover') {
        return { success: true, status: 'sent' as const, retryAllowed: false }
      }
      return { success: false, status: 'failed' as const, retryAllowed: false }
    } catch {
      // A timeout may happen after Apps Script has already sent the Telegram alert.
      return { success: false, status: 'unknown' as const, retryAllowed: false }
    }
  },
})
