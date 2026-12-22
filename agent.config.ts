import { z, defineConfig } from '@botpress/runtime'

export default defineConfig({
  name: 'shwe-mya-assistant',
  description: 'Shwe & Mya customer assistant reconstructed from the Production Bot Draft. Source-only until explicitly approved.',
  secrets: {
    HANDOVER_WEBHOOK_SECRET: {
      optional: true,
      description: 'Shared secret for the fixed Apps Script human-handover notification endpoint.',
    },
    APPS_SCRIPT_WEBHOOK_SECRET: {
      optional: true,
      description: 'Shared authentication secret used by the trusted Apps Script and Cloudflare order-quote relay.',
    },
    BOTPRESS_IMAGE_API_KEY: {
      optional: true,
      description: 'Dedicated API key for the private Cloudflare Messenger product-image endpoint.',
    },
  },
  configuration: {
    schema: z.object({
      productSpreadsheetId: z.string().default('1H1xE-bNgszF4f_FmkpwjiDt-D6W0XPPyVmECKfyGydk'),
      appsScriptWebAppUrl: z.string().url().optional(),
      invoiceWorkerBaseUrl: z.string().url().default('https://shwe-mya-invoice.tz94s44kjv.workers.dev'),
    }),
  },
})
