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
    IMAGE_API_KEY: {
      optional: true,
      description: 'Dedicated API key for the private Cloudflare Messenger product-image endpoint.',
    },
  },
  configuration: {
    schema: z.object({
      productSpreadsheetId: z.string().min(1).describe('Set the approved Production spreadsheet ID in the destination account configuration; do not commit it to source.'),
      appsScriptWebAppUrl: z.string().url().optional(),
      invoiceWorkerBaseUrl: z.string().url().default('https://shwe-mya-invoice.tz94s44kjv.workers.dev'),
    }),
  },
})
