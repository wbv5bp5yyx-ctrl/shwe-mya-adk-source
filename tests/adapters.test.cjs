const test = require('node:test')
const assert = require('node:assert/strict')

const { GoogleSheetsProductCatalogReader, GoogleSheetsDeliveryRateReader } = require('../.test-dist/src/adapters/googleSheetsReaders.js')
const { GoogleSheetsOrderStore, GoogleSheetsOrderSnapshotReader, GoogleSheetsPaymentReader } = require('../.test-dist/src/adapters/googleSheetsTransactions.js')
const { quoteDelivery } = require('../.test-dist/src/domain/delivery.js')
const { calculateBasket } = require('../.test-dist/src/domain/checkout.js')
const { createOrderSnapshot } = require('../.test-dist/src/domain/order-snapshot.js')
const { buildVerifiedInvoiceFromSheets } = require('../.test-dist/src/services/verifiedInvoice.js')
const { inquireByProductName } = require('../.test-dist/src/services/productInquiry.js')

const productRows = [
  ['SM-064', 'ငါးနုသန်းခြောက်', '', 'ငါးခြောက်', '10သား', '990', '', 'No', '10', 'https://drive.google.com/file/d/test/view', '', '¥'],
  ['SM-065', 'ငါးရံ့ခြောက်', '', 'ငါးခြောက်', '1 ထုပ်', '1200', '', 'No', '4', '', '0.4', '¥', '2027-01-01'],
]

test('read-only product and delivery adapters use exact ranges and ROWS', async () => {
  const calls = []
  const client = {
    getValues: async input => {
      calls.push(input)
      if (input.range.includes('Products')) return { range: input.range, majorDimension: 'ROWS', values: productRows }
      if (input.range.includes('Delivery Rate')) return { values: [['SMDL-001', 'Japan', 'Yangon', '800', '¥', 'Yes']] }
      throw new Error('unexpected range')
    },
  }
  const config = { spreadsheetId: 'approved-sheet' }
  const products = new GoogleSheetsProductCatalogReader(client, config)
  const name = await products.findByProductNameContains('ငါးနု')
  assert.equal(name.ok, true)
  assert.equal(name.rows.length, 1)
  assert.equal(name.rows[0].expiryDate, '')
  const category = await products.findByCategoryContains('ငါးခြောက်')
  assert.equal(category.ok, true)
  assert.equal(category.rows.length, 2)
  const sku = await products.findByExactSku('SM-064')
  assert.equal(sku.ok, true)
  assert.equal(sku.rows.length, 1)
  const routes = await new GoogleSheetsDeliveryRateReader(client, config).listRoutes()
  assert.equal(routes.ok, true)
  assert.equal(routes.rows[0].ratePerKg, 800)
  assert.ok(calls.every(call => call.majorDimension === 'ROWS'))
  assert.ok(calls.some(call => call.range === "'Products'!A2:M"))
  assert.ok(calls.some(call => call.range === "'Delivery Rate'!A2:F"))
})

test('verified Japan to Yangon route quotes ¥800/kg and preserves routing/free-delivery rules', () => {
  const route = { routeCode: 'SMDL-001', origin: 'Japan', destination: 'Yangon', ratePerKg: 800, currency: '¥', active: 'Yes' }
  const quote = quoteDelivery({ origin: 'Japan', destination: 'Yangon', totalWeightKg: 7.5, routeRows: [route] })
  assert.equal(quote.status, 'quoted')
  assert.equal(quote.billableWeightKg, 8)
  assert.equal(quote.fee, 6400)
  const free = calculateBasket([{ quantity: 1, unitPrice: 9000, currency: '¥', sale: false, unitWeightKg: 1 }], 800, '¥')
  assert.equal(free.deliveryFee, 0)
  const sale = calculateBasket([{ quantity: 1, unitPrice: 9000, currency: '¥', sale: true, unitWeightKg: 1 }], 800, '¥')
  assert.equal(sale.deliveryFee, 800)
  assert.deepEqual(quoteDelivery({ origin: 'Myanmar', destination: 'Japan', totalWeightKg: 1, routeRows: [route] }), { status: 'redirect', destination: 'S_AND_M_STORE' })
})

function makeSnapshot() {
  return createOrderSnapshot({
    capturedAt: '2026-12-19T05:00:00+06:30',
    lines: [{ sku: 'SM-064', productName: 'ငါးနုသန်းခြောက်', description: '', variant: '10သား', quantity: 2, unitPrice: 990, currency: '¥', unitWeightKg: 0.5, expiryDate: '2027-01-01', sale: false }],
    deliveryRoute: { origin: 'Japan', destination: 'Yangon', routeCode: 'SMDL-001' },
    deliveryRatePerKg: 800,
    deliveryFee: 800,
  })
}

function makeOrder(snapshotJson) {
  return {
    messengerPsid: 'test-psid', customerName: 'Test', phone: '0900000000', address: 'Test address',
    preferredDeliveryDate: '2026-12-20', preferredDeliveryTime: '10:00', createdAt: '2026-12-19T05:00:00+06:30',
    products: 'SM-064 ငါးနုသန်းခြောက်', quantities: '2', goodsSubtotal: 1980, deliveryFee: 800,
    total: 2780, currency: '¥', status: 'Pending', orderLineSnapshotJson: snapshotJson,
  }
}

test('Orders adapter maps A:T, embeds idempotency key, detects duplicates, and never retries uncertain append', async () => {
  const snapshot = makeSnapshot()
  assert.equal(snapshot.ok, true)
  let appendCalls = 0
  let appended
  const client = {
    findRows: async () => [],
    appendValues: async input => { appendCalls++; appended = input; return { updates: { updatedRows: 1, updatedRange: 'Orders!A22:T22' } } },
  }
  const store = new GoogleSheetsOrderStore(client, { spreadsheetId: 'approved-sheet' })
  const result = await store.appendPendingOrder(makeOrder(snapshot.json), 'request-001')
  assert.deepEqual(result, { ok: true, rowNumber: 22 })
  assert.equal(appendCalls, 1)
  const row = appended.values[0]
  assert.equal(row.length, 20)
  assert.equal(row[0], '')
  assert.equal(row[1], '')
  assert.equal(row[3], '')
  assert.equal(row[10], 'Pending')
  assert.equal(row[17], 'test-psid')
  assert.equal(row[18], makeOrder(snapshot.json).createdAt)
  assert.equal(JSON.parse(row[19]).requestKey, 'request-001')

  const duplicateClient = {
    findRows: async () => [{ rowNumber: 4, values: ['', '', 'Test', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'test-psid', '', JSON.stringify({ ...snapshot.snapshot, requestKey: 'request-001' })] }],
    appendValues: async () => { throw new Error('must not append duplicate') },
  }
  const duplicate = await new GoogleSheetsOrderStore(duplicateClient, { spreadsheetId: 'approved-sheet' }).appendPendingOrder(makeOrder(snapshot.json), 'request-001')
  assert.deepEqual(duplicate, { ok: false, reason: 'duplicate' })

  let uncertainCalls = 0
  const uncertain = await new GoogleSheetsOrderStore({
    findRows: async () => [],
    appendValues: async () => { uncertainCalls++; return { updates: { updatedRows: 1, updatedRange: 'unparseable' } } },
  }, { spreadsheetId: 'approved-sheet' }).appendPendingOrder(makeOrder(snapshot.json), 'request-002')
  assert.deepEqual(uncertain, { ok: false, reason: 'invalid_response' })
  assert.equal(uncertainCalls, 1)
})

test('Payment reader fails closed unless a Paid row has staff verification', async () => {
  const paidRow = ['PAY-1', 'SM-100', '2780', '¥', 'Bank Transfer', 'proof-key', 'Paid', 'staff-1', '2026-12-19T05:10:00+06:30', '', '', 'stored', 'Sent', 'file-key', '2026-12-19T05:12:00+06:30', 'meta-id', '']
  const paid = await new GoogleSheetsPaymentReader({ findRows: async () => [{ rowNumber: 2, values: paidRow }], appendValues: async () => { throw Error('read-only') } }, { spreadsheetId: 'approved-sheet' }).findByOrderId('SM-100')
  assert.equal(paid.ok, true)
  assert.equal(paid.payment.status, 'paid')
  assert.equal(paid.payment.verifiedBy, 'staff-1')

  const unverifiedRow = ['PAY-1', 'SM-100', '2780', '¥', 'Bank Transfer', 'proof-key', 'Paid', '', '', '', '', 'stored']
  const unverified = await new GoogleSheetsPaymentReader({ findRows: async () => [{ rowNumber: 2, values: unverifiedRow }], appendValues: async () => { throw Error('read-only') } }, { spreadsheetId: 'approved-sheet' }).findByOrderId('SM-100')
  assert.deepEqual(unverified, { ok: false, reason: 'invalid_response' })
})

test('Orders snapshot reader and invoice gate require matching immutable snapshot and staff-paid payment', async () => {
  const snapshot = makeSnapshot()
  assert.equal(snapshot.ok, true)
  const orders = { findSnapshotByOrderId: async () => ({ ok: true, snapshotJson: snapshot.json }) }
  const paymentsPaid = { findByOrderId: async () => ({ ok: true, payment: { orderId: 'SM-100', amount: 2780, currency: '¥', status: 'paid', verifiedBy: 'staff-1', verifiedAt: '2026-12-19T05:10:00+06:30' } }) }
  const ready = await buildVerifiedInvoiceFromSheets({ orderId: 'SM-100', orders, payments: paymentsPaid })
  assert.equal(ready.status, 'ready')
  const paymentsPending = { findByOrderId: async () => ({ ok: true, payment: { orderId: 'SM-100', amount: 2780, currency: '¥', status: 'pending_staff_verification' } }) }
  const blocked = await buildVerifiedInvoiceFromSheets({ orderId: 'SM-100', orders, payments: paymentsPending })
  assert.equal(blocked.status, 'staff_check')
})


test('product inquiry keeps independently verified products when other matches need review', async () => {
  const base = {
    description: 'description',
    category: 'snack',
    variant: 'standard',
    retailPrice: 1200,
    wholesalePrice: 800,
    promotion: 'No',
    stock: 5,
    imageUrl: '',
    weightKg: 0.5,
    currency: '¥',
    expiryDate: '2027-01-01',
  }
  const valid = { ...base, sku: 'SM-VALID', name: 'Valid Product' }
  const missingExpiry = { ...base, sku: 'SM-EXPIRY', name: 'Expiry Pending', expiryDate: '' }
  const expired = { ...base, sku: 'SM-EXPIRED', name: 'Expired Product', expiryDate: '2026-01-01' }
  const outOfStock = { ...base, sku: 'SM-OUT', name: 'Out of Stock', stock: 0 }
  const saleNeedsStaff = { ...base, sku: 'SM-SALE', name: 'Sale Needs Staff', promotion: 'Yes' }
  let categoryCalls = 0
  const reader = {
    findByProductNameContains: async () => ({ ok: true, rows: [valid, missingExpiry, expired, outOfStock, saleNeedsStaff] }),
    findByCategoryContains: async () => { categoryCalls++; return { ok: true, rows: [] } },
    findByExactSku: async () => ({ ok: true, rows: [] }),
  }

  const result = await inquireByProductName(reader, 'Product', '2026-12-23')
  assert.equal(result.status, 'matched')
  assert.equal(result.products.length, 1)
  assert.equal(result.products[0].sku, 'SM-VALID')
  assert.equal(result.omittedCount, 4)
  assert.equal(result.staffCheckRequired, true)
  assert.ok(result.staffCheckReasons.includes('expiry_date_unverified'))
  assert.ok(result.staffCheckReasons.includes('expired_product_excluded'))
  assert.ok(result.staffCheckReasons.includes('out_of_stock_product_excluded'))
  assert.ok(result.staffCheckReasons.includes('promotion_requires_staff_confirmation'))
  assert.equal('wholesalePrice' in result.products[0], false)
  assert.equal(categoryCalls, 0)
})

test('product inquiry only uses category fallback after a successful empty name search', async () => {
  let categoryCalls = 0
  const row = {
    sku: 'SM-CAT', name: 'Category Match', description: '', category: 'snack',
    variant: '', retailPrice: 1500, wholesalePrice: 900, promotion: 'No',
    stock: 2, imageUrl: '', weightKg: 0.25, currency: 'Ks', expiryDate: '2027-01-01',
  }
  const reader = {
    findByProductNameContains: async () => ({ ok: true, rows: [] }),
    findByCategoryContains: async () => { categoryCalls++; return { ok: true, rows: [row] } },
    findByExactSku: async () => ({ ok: true, rows: [] }),
  }
  const result = await inquireByProductName(reader, 'snack', '2026-12-23')
  assert.equal(result.status, 'matched')
  assert.equal(result.source, 'category')
  assert.equal(result.products.length, 1)
  assert.equal(categoryCalls, 1)
})
