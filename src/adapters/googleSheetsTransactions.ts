import type { PaymentRecord, PaymentStatus } from '../domain/payment-lifecycle'
import { parseOrderSnapshot } from '../domain/order-snapshot'
import type { NewOrderRecord, OrderStore } from '../ports/orderStore'
import type { PaymentReadResult, PaymentStore } from '../ports/paymentStore'
import type { OrderSnapshotReadResult, OrderSnapshotReader } from '../ports/invoiceData'

export interface GoogleSheetsRowMatch {
  rowNumber: number
  values: unknown[]
}

export interface GoogleSheetsTransactionClient {
  /** Exact-match lookup that returns the complete matching row and 1-based row number. */
  findRows(input: {
    spreadsheetId: string
    sheetName: string
    column: string
    value: string
  }): Promise<GoogleSheetsRowMatch[]>

  appendValues(input: {
    spreadsheetId: string
    sheetName: string
    startColumn: string
    majorDimension: 'ROWS'
    values: string[][]
  }): Promise<unknown>
}

export interface GoogleSheetsTransactionConfig {
  spreadsheetId: string
  ordersSheetName?: string
  paymentsSheetName?: string
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

function number(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const raw = text(value).replace(/,/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : null
}

function requestKeyFromSnapshot(json: string): string | null {
  try {
    const value = JSON.parse(json) as Record<string, unknown>
    return typeof value.requestKey === 'string' ? value.requestKey : null
  } catch {
    return null
  }
}

function snapshotWithRequestKey(json: string, requestKey: string, orderId: string): string | null {
  const snapshot = parseOrderSnapshot(json)
  if (!snapshot) return null
  return JSON.stringify({ ...snapshot, requestKey, orderId })
}

const ORDER_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generateOrderId(random: () => number = Math.random): string {
  let suffix = ''
  for (let i = 0; i < 8; i++) {
    suffix += ORDER_ID_ALPHABET[Math.floor(random() * ORDER_ID_ALPHABET.length)]
  }
  return `SM-${suffix}`
}

function appendedRowNumber(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const updates = record.updates && typeof record.updates === 'object'
    ? record.updates as Record<string, unknown>
    : null
  if (!updates || updates.updatedRows !== 1) return null
  const range = text(updates.updatedRange ?? record.tableRange)
  const match = /![A-Z]+(\d+):[A-Z]+(\d+)$/i.exec(range)
  if (!match || match[1] !== match[2]) return null
  const row = Number(match[1])
  return Number.isSafeInteger(row) && row >= 2 ? row : null
}

/**
 * Orders A:T writer. It checks the Messenger PSID's existing rows for the
 * requestKey stored inside T before one append attempt. It never retries an
 * uncertain append. The system auto-generates a unique Order ID
 * (SM-XXXXXXXX) at append time; Customer ID and Telegram/User ID stay blank.
 */
export class GoogleSheetsOrderStore implements OrderStore {
  constructor(
    private readonly client: GoogleSheetsTransactionClient,
    private readonly config: GoogleSheetsTransactionConfig,
  ) {}

  async appendPendingOrder(
    order: NewOrderRecord,
    idempotencyKey: string,
  ): Promise<{ ok: true; rowNumber: number; orderId: string } | { ok: false; reason: 'duplicate' | 'unavailable' | 'invalid_response' }> {
    const key = idempotencyKey.trim()
    if (!key || !this.config.spreadsheetId.trim()) {
      return { ok: false, reason: 'invalid_response' }
    }


    let matches: GoogleSheetsRowMatch[]
    try {
      matches = await this.client.findRows({
        spreadsheetId: this.config.spreadsheetId,
        sheetName: this.config.ordersSheetName ?? 'Orders',
        column: 'R',
        value: order.messengerPsid,
      })
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    if (!Array.isArray(matches) || matches.some(match =>
      !match || !Number.isSafeInteger(match.rowNumber) || !Array.isArray(match.values) || match.values.length < 18
    )) return { ok: false, reason: 'invalid_response' }

    for (const match of matches) {
      if (text(match.values[17]) !== order.messengerPsid) return { ok: false, reason: 'invalid_response' }
      if (requestKeyFromSnapshot(text(match.values[19])) === key) {
        return { ok: false, reason: 'duplicate' }
      }
    }

    // Auto-generate a unique Order ID, collision-checked against column A.
    let orderId = ''
    for (let attempt = 0; attempt < 10 && !orderId; attempt++) {
      const candidate = generateOrderId()
      let existing: GoogleSheetsRowMatch[]
      try {
        existing = await this.client.findRows({
          spreadsheetId: this.config.spreadsheetId,
          sheetName: this.config.ordersSheetName ?? 'Orders',
          column: 'A',
          value: candidate,
        })
      } catch {
        return { ok: false, reason: 'unavailable' }
      }
      if (!Array.isArray(existing)) return { ok: false, reason: 'invalid_response' }
      if (existing.length === 0) orderId = candidate
    }
    if (!orderId) return { ok: false, reason: 'invalid_response' }

    const snapshotJson = snapshotWithRequestKey(order.orderLineSnapshotJson, key, orderId)
    if (!snapshotJson) return { ok: false, reason: 'invalid_response' }

    const row = [
      orderId, // A Order ID: system-generated at confirmation
      '', // B Customer ID
      order.customerName, // C Customer Name
      '', // D Telegram/User ID
      order.products, // E Products; semicolon-separated
      order.quantities, // F Quantity; semicolon-separated
      String(order.goodsSubtotal), // G Subtotal
      String(order.deliveryFee), // H Delivery Fee
      String(order.total), // I Total
      order.address, // J Address
      'Pending', // K Order Status
      order.createdAt, // L Created At
      '', // M Notification Sent
      '', // N Notified At
      order.phone, // O Phone Number
      order.preferredDeliveryDate, // P Preferred Delivery Date
      order.preferredDeliveryTime, // Q Preferred Delivery Time
      order.messengerPsid, // R Messenger PSID
      order.createdAt, // S Last Customer At
      snapshotJson, // T Order Line Snapshot JSON
    ]

    try {
      const result = await this.client.appendValues({
        spreadsheetId: this.config.spreadsheetId,
        sheetName: this.config.ordersSheetName ?? 'Orders',
        startColumn: 'A',
        majorDimension: 'ROWS',
        values: [row],
      })
      const rowNumber = appendedRowNumber(result)
      return rowNumber
        ? { ok: true, rowNumber, orderId }
        : { ok: false, reason: 'invalid_response' }
    } catch {
      // A timeout may occur after the append committed. Never retry here.
      return { ok: false, reason: 'unavailable' }
    }
  }
}

/** Read-only Orders A:T snapshot lookup by system-generated Order ID in column A. */
export class GoogleSheetsOrderSnapshotReader implements OrderSnapshotReader {
  constructor(
    private readonly client: GoogleSheetsTransactionClient,
    private readonly config: GoogleSheetsTransactionConfig,
  ) {}

  async findSnapshotByOrderId(orderId: string): Promise<OrderSnapshotReadResult> {
    const id = orderId.trim()
    if (!id || !this.config.spreadsheetId.trim()) return { ok: false, reason: 'invalid_response' }
    try {
      const rows = await this.client.findRows({
        spreadsheetId: this.config.spreadsheetId,
        sheetName: this.config.ordersSheetName ?? 'Orders',
        column: 'A',
        value: id,
      })
      if (!Array.isArray(rows)) return { ok: false, reason: 'invalid_response' }
      if (rows.length === 0) return { ok: true, snapshotJson: null }
      if (rows.length !== 1 || !Array.isArray(rows[0].values) || rows[0].values.length < 20 ||
          text(rows[0].values[0]) !== id || !text(rows[0].values[19])) {
        return { ok: false, reason: 'invalid_response' }
      }
      const snapshotJson = text(rows[0].values[19])
      if (!parseOrderSnapshot(snapshotJson)) return { ok: false, reason: 'invalid_response' }
      return { ok: true, snapshotJson }
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
  }
}

function paymentStatus(value: string): PaymentStatus | null {
  switch (value) {
    case 'Paid': return 'paid'
    case 'Rejected': return 'rejected'
    case 'Pending':
    case 'Pending Verification':
    case 'Pending Staff Verification': return 'pending_staff_verification'
    case '':
    case 'Not Received': return 'not_received'
    default: return null
  }
}

/** Read-only Payments A:L lookup. It never changes payment status or verification fields. */
export class GoogleSheetsPaymentReader implements PaymentStore {
  constructor(
    private readonly client: GoogleSheetsTransactionClient,
    private readonly config: GoogleSheetsTransactionConfig,
  ) {}

  async findByOrderId(orderId: string): Promise<PaymentReadResult> {
    const id = orderId.trim()
    if (!id || !this.config.spreadsheetId.trim()) return { ok: false, reason: 'invalid_response' }
    let rows: GoogleSheetsRowMatch[]
    try {
      rows = await this.client.findRows({
        spreadsheetId: this.config.spreadsheetId,
        sheetName: this.config.paymentsSheetName ?? 'Payments',
        column: 'B',
        value: id,
      })
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    if (!Array.isArray(rows)) return { ok: false, reason: 'invalid_response' }
    if (rows.length === 0) return { ok: true, payment: null }
    if (rows.length !== 1 || !Array.isArray(rows[0].values) || rows[0].values.length < 12) {
      return { ok: false, reason: 'invalid_response' }
    }

    const row = rows[0].values
    const paymentId = text(row[0])
    const matchedOrderId = text(row[1])
    const amount = number(row[2])
    const currency = text(row[3])
    const status = paymentStatus(text(row[6]))
    const verifiedBy = text(row[7])
    const verifiedAt = text(row[8])
    if (!paymentId || matchedOrderId !== id || amount === null || amount <= 0 ||
        (currency !== 'Ks' && currency !== '¥') || !status ||
        (status === 'paid' && (!verifiedBy || !verifiedAt))) {
      return { ok: false, reason: 'invalid_response' }
    }

    const payment: PaymentRecord = {
      orderId: matchedOrderId,
      amount,
      currency,
      status,
      proofReference: text(row[5]) || undefined,
      verifiedBy: verifiedBy || undefined,
      verifiedAt: verifiedAt || undefined,
    }
    return { ok: true, payment }
  }
}
