import { actions } from '@botpress/runtime'
import {
  GoogleSheetsDeliveryRateReader,
  GoogleSheetsProductCatalogReader,
  type GoogleSheetsReaderConfig,
  type GoogleSheetsReadClient,
} from './googleSheetsReaders'

/**
 * Bind the read-only adapter boundary to the installed Botpress Google Sheets
 * integration. ADK generates the typed `actions.gsheets` namespace after the
 * project is linked to the Development Bot and the `gsheets` dependency is
 * present in its dependency snapshot.
 *
 * This module deliberately exposes no append/update/delete action.
 */
export function createBotpressGoogleSheetsReaders(config: GoogleSheetsReaderConfig) {
  // The `gsheets` integration alias is confirmed by the Botpress tool reference.
  // Cast only this action boundary because the repository is not yet linked to
  // the Development Bot, so ADK has not generated the integration declaration.
  const gsheets = (actions as unknown as {
    gsheets: {
      getValues(input: { spreadsheetId: string; range: string; majorDimension: 'ROWS' }): Promise<unknown>
    }
  }).gsheets

  const client: GoogleSheetsReadClient = {
    getValues: async ({ spreadsheetId, range, majorDimension }) => {
      return gsheets.getValues({ spreadsheetId, range, majorDimension })
    },
  }

  return {
    products: new GoogleSheetsProductCatalogReader(client, config),
    deliveryRates: new GoogleSheetsDeliveryRateReader(client, config),
  }
}
