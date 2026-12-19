const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(__dirname + '/../Invoice.gs', 'utf8');
const calls = [];
const ctx = {
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: n => ({
        INVOICE_WORKER_URL: 'https://example.invalid',
        APPS_SCRIPT_WEBHOOK_SECRET: 'test-only-secret'
      })[n] || ''
    })
  },
  Logger: { log: () => {} },
  SpreadsheetApp: { flush: () => {} },
  Utilities: {
    formatDate: d => d.toISOString().slice(0, 16).replace('T', ' ')
  },
  UrlFetchApp: {
    fetch: (url, opts) => {
      calls.push({ url, opts });
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          success: true,
          key: 'invoices/INV_SM-TEST.pdf'
        })
      };
    }
  },
  Date, Number, String, JSON, Math, RegExp, Error, isNaN, parseInt, parseFloat
};

vm.createContext(ctx);
vm.runInContext(src, ctx);

const now = new Date();
const orderHeaders = [
  'Order ID', 'Customer Name', 'Products', 'Quantity', 'Subtotal',
  'Delivery Fee', 'Total', 'Address', 'Messenger PSID',
  'Last Customer At', 'Order Line Snapshot JSON'
];
const snapshot = [{
  sku: 'SKU-001',
  productName: 'Product A',
  variant: 'Size M',
  quantity: 2,
  unitPrice: 3000,
  currency: 'Ks',
  weightKg: 1.5,
  expiryDate: '2027-12-31',
  promotionStatus: 'No',
  priceSource: 'retail_price'
}];
const orderValues = [
  'SM-TEST', 'Test Customer', 'Product A (Size M)', '2',
  '6000', '1000', '7000', 'Test Address', '1234567890123456',
  now, JSON.stringify(snapshot)
];
const orderDisplay = [
  'SM-TEST', 'Test Customer', 'Product A (Size M)', '2',
  '6000', '1000', '7000', 'Test Address', '1234567890123456',
  now.toISOString(), JSON.stringify(snapshot)
];
const makeOrderSheet = display => ({
  getLastColumn: () => orderHeaders.length,
  getRange: row => ({
    getDisplayValues: () => row === 1 ? [orderHeaders] : [display],
    getValues: () => row === 1 ? [orderHeaders] : [orderValues]
  })
});

const paymentHeaders = [
  'Invoice Status', 'Invoice File Key', 'Invoice Sent At', 'Invoice Error',
  'Payment Status', 'Order ID', 'Currency', 'Amount', 'Verified By', 'Verified At'
];
const paymentValues = [
  '', '', '', '', 'Paid', 'SM-TEST', 'Ks', '7000', 'Staff', now
];
const paymentDisplay = [
  '', '', '', '', 'Paid', 'SM-TEST', 'Ks', '7000', 'Staff', now.toISOString()
];
const paymentSheet = {
  getLastColumn: () => paymentHeaders.length,
  getRange: () => ({
    getValues: () => [paymentValues],
    getDisplayValues: () => [paymentDisplay],
    setValue: () => {},
    clearContent: () => {}
  })
};
const paymentCol = Object.fromEntries(paymentHeaders.map((h, i) => [h, i]));
const orderCol = Object.fromEntries(orderHeaders.map((h, i) => [h, i]));

const result = ctx.createInvoiceAfterPayment_(
  null, paymentSheet, 2, paymentValues, paymentCol,
  makeOrderSheet(orderDisplay), 2, orderCol, 'Staff'
);
assert.equal(result.success, true);
assert.equal(calls.length, 1);
const payload = JSON.parse(calls[0].opts.payload);
assert.equal(payload.items[0].unitPrice, 3000);
assert.equal(payload.items[0].quantity, 2);
assert.equal(payload.items[0].name, 'Product A (Size M)');
assert.equal(payload.currency, 'Ks');

const beforeNegativeTests = calls.length;
const missing = orderDisplay.slice();
missing[10] = '';
assert.throws(
  () => ctx.createInvoiceAfterPayment_(null, paymentSheet, 2, paymentValues, paymentCol, makeOrderSheet(missing), 2, orderCol, 'Staff'),
  /Order Line Snapshot JSON is missing/
);
assert.equal(calls.length, beforeNegativeTests);

const wrongSubtotal = orderDisplay.slice();
wrongSubtotal[10] = JSON.stringify([{ ...snapshot[0], unitPrice: 2500 }]);
assert.throws(
  () => ctx.createInvoiceAfterPayment_(null, paymentSheet, 2, paymentValues, paymentCol, makeOrderSheet(wrongSubtotal), 2, orderCol, 'Staff'),
  /does not match the recorded order Subtotal/
);
assert.equal(calls.length, beforeNegativeTests);

const invalidExpiry = orderDisplay.slice();
invalidExpiry[10] = JSON.stringify([{ ...snapshot[0], expiryDate: '2027-02-30' }]);
assert.throws(
  () => ctx.createInvoiceAfterPayment_(null, paymentSheet, 2, paymentValues, paymentCol, makeOrderSheet(invalidExpiry), 2, orderCol, 'Staff'),
  /not a real calendar date/
);
assert.equal(calls.length, beforeNegativeTests);

console.log('PASS: snapshot payload; missing snapshot, subtotal mismatch, and invalid expiry all fail closed.');
