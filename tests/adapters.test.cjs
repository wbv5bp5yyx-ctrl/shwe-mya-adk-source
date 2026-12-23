const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { GoogleSheetsProductCatalogReader, GoogleSheetsDeliveryRateReader } = require('../.test-dist/src/adapters/googleSheetsReaders.js')
const { GoogleSheetsOrderStore, GoogleSheetsOrderSnapshotReader, GoogleSheetsPaymentReader } = require('../.test-dist/src/adapters/googleSheetsTransactions.js')
const { quoteDelivery, lookupDeliveryRate } = require('../.test-dist/src/domain/delivery.js')
const { productionPlaybookIndex, getProductionPlaybook } = require('../.test-dist/src/conversations/workflowCatalog.js')
const { adkPlaybookOverrides } = require('../.test-dist/src/conversations/adkPlaybookOverrides.js')
const { calculateBasket } = require('../.test-dist/src/domain/checkout.js')
const { createOrderSnapshot, createDomesticOrderSnapshot, parseOrderSnapshot } = require('../.test-dist/src/domain/order-snapshot.js')
const { toCustomerProductCard, toCustomerProductInquiryCard } = require('../.test-dist/src/domain/customer-product.js')
const { normalizeExpiryDate, isExpired } = require('../.test-dist/src/domain/catalog.js')
const { buildVerifiedInvoiceFromSheets } = require('../.test-dist/src/services/verifiedInvoice.js')


test('route-only delivery lookup accepts one exact active row and fails closed on duplicates', () => {
  const routeRows = [{ routeCode: 'JP-YGN', origin: 'Japan', destination: 'Yangon', ratePerKg: 800, currency: '¥', active: 'Yes' }]
  assert.deepEqual(lookupDeliveryRate({ origin: 'Japan', destination: 'Yangon', routeRows }), {
    status: 'matched', routeCode: 'JP-YGN', origin: 'Japan', destination: 'Yangon', ratePerKg: 800, currency: '¥',
  })
  assert.equal(lookupDeliveryRate({ origin: 'Japan', destination: 'Yangon', routeRows: [...routeRows, ...routeRows] }).reason, 'duplicate_active_routes')
  assert.equal(lookupDeliveryRate({ origin: 'Myanmar', destination: 'Japan', routeRows }).status, 'redirect')
  assert.equal(lookupDeliveryRate({ origin: 'Japan', destination: 'Japan', routeRows }).status, 'staff_packing_required')
})

test('ADK workflow routing excludes the internal admin test and contains no legacy Botpress tool calls', () => {
  assert.equal(getProductionPlaybook('01MA1WY38D6BTABXTPHA17YN96'), null)
  assert.equal(productionPlaybookIndex.includes('01MA1WY38D6BTABXTPHA17YN96'), false)
  assert.equal(Object.keys(adkPlaybookOverrides).length, 12)
  for (const instructions of Object.values(adkPlaybookOverrides)) {
    assert.doesNotMatch(instructions, /@gsheets_(?:getValues|findRows|appendValues)|@http_[A-Za-z0-9]+|@send_product_image_test_recipient_only/)
  }
})

const productRows = [
  ['SM-064', 'ငါးနုသန်းခြောက်', '', 'ငါးခြောက်', '10သား', '990', '', 'No', '10', 'https://drive.google.com/file/d/test/view', '', '¥'],
  ['SM-065', 'ငါးရံ့ခြောက်', '', 'ငါးခြောက်', '1 ထုပ်', '1200', '', 'No', '4', '', '0.4', '¥', '2027-01-01'],
]

test('ambiguous product lookup is handed to staff and destination spreadsheet ID is not committed', () => {
  const lookupSource = fs.readFileSync(path.join(__dirname, '../src/tools/productLookup.ts'), 'utf8')
  const configSource = fs.readFileSync(path.join(__dirname, '../agent.config.ts'), 'utf8')
  assert.match(lookupSource, /status: 'staff_check', reason: 'ambiguous_product_match'/)
  assert.match(lookupSource, /const isSku = Boolean\(sku && sku\.trim\(\)\)/)
  assert.doesNotMatch(lookupSource, /choose_variant|rowNumber|selectedName|selectedVariant/)
  assert.doesNotMatch(configSource, /1H1xE-/)
  assert.match(configSource, /productSpreadsheetId: z\.string\(\)\.min\(1\)/)
})

test('read-only product adapter scans 40-row chunks, stops after two empty chunks and rereads exact rows', async () => {
  const calls = []
  const client = {
    getValues: async input => {
      calls.push(input)
      const range = input.range
      if (range === "'Products'!B2:B41") return { values: [['ငါးနုသန်းခြောက်'], ['ငါးရံ့ခြောက်']] }
      if (range === "'Products'!D2:D41") return { values: [['ငါးခြောက်'], ['ငါးခြောက်']] }
      if (range === "'Products'!A2:A41") return { values: [['SM-064'], ['SM-065']] }
      if (range === "'Products'!B42:B81" || range === "'Products'!B82:B121" ||
          range === "'Products'!D42:D81" || range === "'Products'!D82:D121" ||
          range === "'Products'!A42:A81" || range === "'Products'!A82:A121") return { values: [] }
      if (range === "'Products'!A2:M2") return { values: [productRows[0]] }
      if (range === "'Products'!A3:M3") return { values: [productRows[1]] }
      if (range === "'Products'!B2:E2") return { values: [['ငါးနုသန်းခြောက်', '', 'ငါးခြောက်', '10သား']] }
      if (range === "'Products'!B3:E3") return { values: [['ငါးရံ့ခြောက်', '', 'ငါးခြောက်', '1 ထုပ်']] }
      if (range === "'Delivery Rate'!A2:F") return { values: [['SMDL-001', 'Japan', 'Yangon', '800', '¥', 'Yes']] }
      throw new Error('unexpected range: ' + range)
    },
  }
  const config = { spreadsheetId: 'approved-sheet' }
  const products = new GoogleSheetsProductCatalogReader(client, config)
  const name = await products.findByProductNameContains('ငါးနု')
  assert.equal(name.ok, true)
  assert.equal(name.rows.length, 1)
  assert.equal(name.rows[0].expiryDate, '')
  assert.equal(name.rows[0].rowNumber, 2)
  const category = await products.findByCategoryContains('ငါးခြောက်')
  assert.equal(category.ok, true)
  assert.equal(category.rows.length, 2)
  assert.equal(category.rows[0].sku, '')
  assert.equal(category.rows[0].rowNumber, 2)
  const selected = await products.findByRowNumber(3)
  assert.equal(selected.ok, true)
  assert.equal(selected.rows[0].sku, 'SM-065')
  const sku = await products.findByExactSku('SM-064')
  assert.equal(sku.ok, true)
  assert.equal(sku.rows.length, 1)
  const routes = await new GoogleSheetsDeliveryRateReader(client, config).listRoutes()
  assert.equal(routes.ok, true)
  assert.equal(routes.rows[0].ratePerKg, 800)
  assert.ok(calls.every(call => call.majorDimension === 'ROWS'))
  assert.ok(calls.filter(call => call.range.includes('Products') && /:[A-Z]\d+$/.test(call.range)).length >= 3)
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

test('expiry dates normalize day-first dot, slash, hyphen and ISO formats with Gregorian validation', () => {
  assert.deepEqual(normalizeExpiryDate('12.2.2027'), { iso: '2027-02-12', display: '12.02.2027' })
  assert.deepEqual(normalizeExpiryDate('12/2/2027'), { iso: '2027-02-12', display: '12.02.2027' })
  assert.deepEqual(normalizeExpiryDate('12-02-2027'), { iso: '2027-02-12', display: '12.02.2027' })
  assert.deepEqual(normalizeExpiryDate('2028-02-29'), { iso: '2028-02-29', display: '29.02.2028' })
  assert.equal(normalizeExpiryDate('31.2.2027'), null)
  assert.equal(normalizeExpiryDate('12/2/27'), null)
  assert.equal(isExpired('12.2.2027', '2027-02-11'), false)
  assert.equal(isExpired('12.2.2027', '2027-02-13'), true)
})

test('blank expiry and missing weight do not block product inquiry display', () => {
  const result = toCustomerProductCard({
    sku: 'SM-064', name: 'ငါးနုသန်းခြောက်', description: '', category: 'ငါးခြောက်',
    variant: '10သား', retailPrice: 990, wholesalePrice: null, promotion: 'No',
    stock: 10, imageUrl: 'https://drive.google.com/file/d/private/view',
    weightKg: null, currency: '¥', expiryDate: '',
  }, '2026-12-23')
  assert.equal(result.status, 'ready')
  assert.equal(result.product.expiryDate, '')
})

test('sale item inquiry hides price but keeps safe image availability for handover', () => {
  const result = toCustomerProductInquiryCard({
    sku: 'SM-064', name: 'ငါးနုသန်းခြောက်', description: '', category: 'ငါးခြောက်',
    variant: '10သား', retailPrice: 990, wholesalePrice: 700, promotion: 'Yes',
    stock: 5, imageUrl: 'https://drive.google.com/file/d/private/view',
    weightKg: null, currency: '¥', expiryDate: '12.2.2027',
  }, '2026-12-23')
  assert.equal(result.status, 'matched')
  assert.equal(result.product.priceStatus, 'staff_check')
  assert.equal(result.product.retailPrice, undefined)
  assert.equal(result.product.imageAvailable, true)
  assert.equal(result.product.stockQuantity, 5)
  assert.equal(result.product.expiryDate, '12.02.2027')
})

test('domestic Japan snapshot v2 is valid before and after staff packing selection', () => {
  const created = createDomesticOrderSnapshot({
    capturedAt: '2026-12-23T10:00:00+06:30',
    destinationPrefecture: '埼玉県',
    destinationCity: 'さいたま市',
    lines: [{
      sku: 'SM-064', productName: 'ငါးနုသန်းခြောက်', description: '',
      variant: '10သား', quantity: 2, unitPrice: 990, currency: '¥',
      unitWeightKg: 0.5, expiryDate: '', sale: false, priceSource: 'retail_price',
    }],
  })
  assert.equal(created.ok, true)
  assert.equal(created.snapshot.version, 2)
  assert.equal(created.snapshot.deliveryMode, 'JP_DOMESTIC_SIZE')
  assert.equal(created.snapshot.deliveryFee, 0)
  assert.equal(parseOrderSnapshot(created.json).version, 2)

  const selected = {
    ...created.snapshot,
    deliveryRoute: {
      origin: '東京都',
      destination: '埼玉県',
      destinationCity: 'さいたま市',
      routeCode: 'JP-DOMESTIC-SIZE',
    },
    packingType: '80 Size',
    baseDeliveryFee: 1200,
    freeDelivery: false,
    packingSelectedAt: '2026-12-23T10:30:00+06:30',
    deliveryFee: 1200,
    total: 3180,
  }
  assert.equal(parseOrderSnapshot(JSON.stringify(selected)).version, 2)
  assert.equal(parseOrderSnapshot(JSON.stringify({ ...selected, total: 3000 })), null)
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

test('blank Messenger PSID remains optional and duplicate lookup still uses exact blank R value', async () => {
  const snapshot = makeSnapshot()
  const existing = { ...JSON.parse(snapshot.json), requestKey: 'request-blank' }
  const values = Array(20).fill('')
  values[19] = JSON.stringify(existing)
  let lookup
  const client = {
    findRows: async input => { lookup = input; return [{ rowNumber: 22, values }] },
    appendValues: async () => { throw new Error('must not append duplicate') },
  }
  const store = new GoogleSheetsOrderStore(client, { spreadsheetId: 'approved-sheet' })
  const order = { ...makeOrder(snapshot.json), messengerPsid: '' }
  const result = await store.appendPendingOrder(order, 'request-blank')
  assert.deepEqual(result, { ok: false, reason: 'duplicate' })
  assert.equal(lookup.value, '')
  assert.equal(lookup.column, 'R')
})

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
  assert.equal(result.ok, true)
  assert.equal(result.rowNumber, 22)
  assert.match(result.orderId, /^SM-[A-Z2-9]{8}$/)
  assert.equal(appendCalls, 1)
  const row = appended.values[0]
  assert.equal(row.length, 20)
  assert.equal(row[0], result.orderId)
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
