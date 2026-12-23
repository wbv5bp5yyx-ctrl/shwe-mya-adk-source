import { actions } from '@botpress/runtime'
import {
  GoogleSheetsOrderSnapshotReader,
  GoogleSheetsOrderStore,
  GoogleSheetsPaymentReader,
  type GoogleSheetsTransactionClient,
  type GoogleSheetsTransactionConfig,
} from './googleSheetsTransactions'

/**
 * Concrete Botpress Google Sheets transaction action boundary.
 *
 * The action IDs and schemas were verified from the connected integration:
 * - findRows: spreadsheetId, sheetName, searchColumn, searchValue
 * - appendValues: spreadsheetId, sheetName, startColumn, majorDimension, values
 *
 * This client exposes only the operations required by the Order/Payment
 * adapters. It does not expose updateRow or payment status mutation.
 */
export function createBotpressGoogleSheetsTransactionClient(): GoogleSheetsTransactionClient {
  const gsheets = (actions as unknown as {
    gsheets: {
      findRows(input: {
        spreadsheetId: string
        sheetName: string
        searchColumn: string
        searchValue: string
      }): Promise<{ rows: Array<{ rowIndex: number; values: unknown[] }>; totalMatches: number }>
      appendValues(input: {
        spreadsheetId: string
        sheetName: string
        startColumn: string
        majorDimension: 'ROWS'
        values: string[][]
      }): Promise<unknown>
    }
  }).gsheets

  return {
    findRows: async ({ spreadsheetId, sheetName, column, value }) => {
      const result = await gsheets.findRows({
        spreadsheetId,
        sheetName,
        searchColumn: column,
        searchValue: value,
      })
      if (!result || !Array.isArray(result.rows)) {
        throw new Error('Invalid Google Sheets findRows response')
      }
      return result.rows.map(row => ({
        rowNumber: row.rowIndex,
        values: row.values,
      }))
    },
    appendValues: input => gsheets.appendValues(input),
  }
}

/** Build the concrete adapters using the verified Botpress action boundary. */
export function createBotpressGoogleSheetsTransactions(config: GoogleSheetsTransactionConfig) {
  const client = createBotpressGoogleSheetsTransactionClient()
  return {
    orders: new GoogleSheetsOrderStore(client, config),
    orderSnapshots: new GoogleSheetsOrderSnapshotReader(client, config),
    payments: new GoogleSheetsPaymentReader(client, config),
  }
}


/** Read the exact Orders A:T header row before any append; this is read-only. */
export async function readProductionOrdersHeaders(spreadsheetId: string): Promise<string[] | null> {
  if (!spreadsheetId.trim()) return null
  const gsheets = (actions as unknown as {
    gsheets: {
      getValues(input: {
        spreadsheetId: string
        range: string
        majorDimension: 'ROWS'
      }): Promise<unknown>
    }
  }).gsheets
  const result = await gsheets.getValues({
    spreadsheetId,
    range: "'Orders'!A1:T1",
    majorDimension: 'ROWS',
  })
  let values: unknown[][] | null = null
  if (Array.isArray(result)) {
    values = result.every(Array.isArray) ? result as unknown[][] : null
  } else if (result && typeof result === 'object') {
    const record = result as Record<string, unknown>
    const candidate = record.values ?? record.data
    if (Array.isArray(candidate) && candidate.every(Array.isArray)) values = candidate as unknown[][]
    else if (candidate && typeof candidate === 'object') {
      const nested = (candidate as Record<string, unknown>).values
      if (Array.isArray(nested) && nested.every(Array.isArray)) values = nested as unknown[][]
    }
  }
  if (!values || values.length !== 1 || values[0].length !== 20) return null
  return values[0].map(value => String(value ?? '').trim())
}
