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
  const client: GoogleSheetsReadClient = {
    getValues: async ({ spreadsheetId, range, majorDimension }) => {
      return actions.gsheets.getValues({
        spreadsheetId,
        range,
        majorDimension,
      })
    },
  }

  return {
    products: new GoogleSheetsProductCatalogReader(client, config),
    deliveryRates: new GoogleSheetsDeliveryRateReader(client, config),
  }
}
