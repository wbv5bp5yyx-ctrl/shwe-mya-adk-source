import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeSheet {
  constructor(headers, rows) {
    this.raw = [headers, ...rows.map(row => row.raw)];
    this.display = [headers, ...rows.map(row => row.display)];
  }
  getLastRow() { return this.raw.length; }
  getLastColumn() { return this.raw[0].length; }
  getRange(row, col, numRows, numCols) {
    const sheet = this;
    const getMatrix = source => {
      const result = [];
      for (let r = row - 1; r < row - 1 + numRows; r++) {
        result.push(source[r].slice(col - 1, col - 1 + numCols));
      }
      return result;
    };
    return {
      getValues() { return getMatrix(sheet.raw); },
      getDisplayValues() { return getMatrix(sheet.display); },
      createTextFinder(needle) {
        return {
          matchEntireCell() { return this; },
          findAll() {
            const matches = [];
            for (let r = row - 1; r < row - 1 + numRows; r++) {
              if (String(sheet.display[r][col - 1] ?? '') === String(needle)) {
                matches.push({ getRow: () => r + 1 });
              }
            }
            return matches;
          }
        };
      }
    };
  }
}

function makeFixture(overrides = {}) {
  const orderHeaders = [
    'Order ID', 'Customer ID', 'Customer Name', 'Telegram/User ID',
    'Products', 'Quantity', 'Subtotal', 'Delivery Fee', 'Total',
    'Address', 'Order Status', 'Created At', 'Notification Sent',
    'Notified At', 'Phone Number', 'Preferred Delivery Date',
    'Preferred Delivery Time', 'Messenger PSID', 'Last Customer At',
    'Order Line Snapshot JSON'
  ];
  const paymentHeaders = [
    'Payment ID', 'Order ID', 'Amount', 'Currency', 'Payment Method',
    'Proof Reference', 'Payment Status', 'Verified By', 'Verified At',
    'Notification Sent', 'Notified At', 'Proof Delivery Status',
    'Invoice Status', 'Invoice File Key', 'Invoice Sent At',
    'Meta Message ID', 'Invoice Error'
  ];
  const capturedAt = '2026-12-19T05:00:00.000Z';
  const lastCustomerAt = new Date('2026-12-19T05:30:00.000Z');
  const snapshot = {
    version: 1,
    capturedAt,
    lines: [{
      sku: 'SM-TEST-01',
      productName: 'Test Product',
      description: 'Test',
      variant: 'Default',
      quantity: 1,
      unitPrice: 1000,
      currency: 'Ks',
      unitWeightKg: 0.5,
      expiryDate: '',
      sale: false
    }],
    currency: 'Ks',
    goodsSubtotal: 1000,
    totalWeightKg: 0.5,
    billableWeightKg: 1,
    deliveryRoute: { origin: 'Japan', destination: 'Yangon', routeCode: 'TEST-ROUTE' },
    deliveryRatePerKg: 100,
    deliveryFee: 100,
    total: 1100
  };
  const order = [
    'SM-TEST-ORDER', '', 'Test Customer', '', 'Test Product', '1',
    1000, 100, 1100, 'Test Address', 'Confirmed', new Date(capturedAt),
    '', '', '0900000000', '', '', '123456789012345',
    lastCustomerAt, JSON.stringify(snapshot)
  ];
  const payment = [
    'PAY-TEST-01', 'SM-TEST-ORDER', 1100, 'Ks', 'Bank Transfer', '',
    'Paid', 'Telegram: Test Staff [ID: 123]', new Date('2026-12-19T05:45:00.000Z'),
    '', '', '', '', '', '', '', ''
  ];
  const orderDisplay = order.map((v, i) => {
    if (i === 6 || i === 7 || i === 8) return String(v);
    if (v instanceof Date) return v.toISOString();
    return String(v ?? '');
  });
  const paymentDisplay = payment.map(v => v instanceof Date ? v.toISOString() : String(v ?? ''));
  if (overrides.paymentAmount !== undefined) {
    payment[2] = overrides.paymentAmount;
    paymentDisplay[2] = String(overrides.paymentAmount);
  }
  if (overrides.paymentStatus !== undefined) {
    payment[6] = overrides.paymentStatus;
    paymentDisplay[6] = String(overrides.paymentStatus);
  }
  if (overrides.paymentCurrency !== undefined) {
    payment[3] = overrides.paymentCurrency;
    paymentDisplay[3] = String(overrides.paymentCurrency);
  }
  if (overrides.orderStatus !== undefined) {
    order[10] = overrides.orderStatus;
    orderDisplay[10] = String(overrides.orderStatus);
  }
  if (overrides.snapshot !== undefined) {
    order[19] = overrides.snapshot;
    orderDisplay[19] = String(overrides.snapshot);
  }
  if (overrides.psid !== undefined) {
    order[17] = overrides.psid;
    orderDisplay[17] = String(overrides.psid);
  }

  const orders = new FakeSheet(orderHeaders, [{ raw: order, display: orderDisplay }]);
  const payments = new FakeSheet(paymentHeaders, [{ raw: payment, display: paymentDisplay }]);
  const props = { getProperty: key => key === 'APPS_SCRIPT_WEBHOOK_SECRET' ? 'test-secret' : null };
  const sandbox = {
    PropertiesService: { getScriptProperties: () => props },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: name => name === 'Orders' ? orders : name === 'Payments' ? payments : null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Date, JSON, Math, Number, String, Array, Object, RegExp, isFinite
  };
  const source = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  vm.runInNewContext(source, sandbox);
  return { verify: sandbox.getVerifiedInvoiceData_, orders, payments, orderHeaders, paymentHeaders, order, payment };
}

function invoke(fixture, overrides = {}) {
  return JSON.parse(JSON.stringify(fixture.verify({
    secret: overrides.secret ?? 'test-secret',
    orderId: overrides.orderId ?? 'SM-TEST-ORDER',
    paymentId: overrides.paymentId ?? 'PAY-TEST-01'
  })));
}

const valid = makeFixture();
const accepted = invoke(valid);
assert.equal(accepted.success, true);
assert.equal(accepted.authorized, true);
assert.equal(accepted.invoice.invoiceNumber, 'INV-SM-TEST-ORDER');
assert.equal(accepted.invoice.paymentStatus, 'Paid');
assert.equal(accepted.invoice.items[0].unitPrice, 1000);
assert.equal(accepted.invoice.psid, '123456789012345');
assert.equal(accepted.invoice.lastCustomerMessageAt, '2026-12-19T05:30:00.000Z');

assert.equal(invoke(makeFixture(), { secret: 'wrong-secret' }).reason, 'unauthorized');
assert.equal(invoke(makeFixture({ paymentStatus: 'Pending' })).reason, 'order_or_payment_not_confirmed');
assert.equal(invoke(makeFixture({ orderStatus: 'Pending' })).reason, 'order_or_payment_not_confirmed');
assert.equal(invoke(makeFixture({ paymentAmount: 1200 })).reason, 'sheet_amount_or_currency_mismatch');
assert.equal(invoke(makeFixture({ paymentCurrency: '¥' })).reason, 'sheet_amount_or_currency_mismatch');
assert.equal(invoke(makeFixture({ snapshot: '' })).reason, 'order_snapshot_missing');
assert.equal(invoke(makeFixture({ psid: '' })).invoice.psid, '');

const duplicate = makeFixture();
const duplicateOrder = [...duplicate.order];
duplicate.orders.raw.push(duplicateOrder);
duplicate.orders.display.push(duplicateOrder.map(v => v instanceof Date ? v.toISOString() : String(v ?? '')));
assert.equal(invoke(duplicate).reason, 'record_not_unique');

console.log('Verified invoice endpoint tests passed (15 assertions).');
