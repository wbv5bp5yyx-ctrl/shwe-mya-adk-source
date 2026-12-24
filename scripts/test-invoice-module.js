import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const workerUrl = 'https://shwe-mya-invoice.tz94s44kjv.workers.dev';
const properties = new Map([
  ['INVOICE_WORKER_URL', workerUrl],
  ['APPS_SCRIPT_WEBHOOK_SECRET', 'test-secret'],
]);
const calls = [];
let mockStatus = 200;
let mockBody = { success: true, status: 'sent', key: 'invoices/INV-SM-TEST.pdf' };

const sandbox = {
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: key => properties.get(key) || null }),
  },
  UrlFetchApp: {
    fetch: (url, options) => {
      calls.push({ url, options });
      return {
        getResponseCode: () => mockStatus,
        getContentText: () => typeof mockBody === 'string' ? mockBody : JSON.stringify(mockBody),
      };
    },
  },
  JSON, String, Number, Math, Date, RegExp, Array, Object, Error, isFinite,
};
const source = fs.readFileSync(new URL('../apps-script/Invoice.gs', import.meta.url), 'utf8');
vm.runInNewContext(source, sandbox);

const config = sandbox.invoiceWorkerConfig_();
assert.equal(config.baseUrl, workerUrl);
assert.equal(config.apiSecret, 'test-secret');

const result = sandbox.invoicePostWorker_('/invoice', {
  orderId: 'SM-TEST',
  paymentId: 'PAY-TEST',
});
assert.equal(result.success, true);
assert.equal(calls.length, 1);
assert.equal(calls[0].url, workerUrl + '/invoice');
assert.equal(calls[0].options.headers['X-API-Key'], 'test-secret');
assert.equal(JSON.parse(calls[0].options.payload).orderId, 'SM-TEST');

// Production v40: blank/mismatched INVOICE_WORKER_URL falls back to the
// approved Worker URL instead of throwing.
properties.delete('INVOICE_WORKER_URL');
assert.equal(sandbox.invoiceWorkerConfig_().baseUrl, workerUrl);
properties.set('INVOICE_WORKER_URL', 'https://example.com');
assert.equal(sandbox.invoiceWorkerConfig_().baseUrl, workerUrl);
properties.set('INVOICE_WORKER_URL', workerUrl);

mockStatus = 403;
mockBody = { error: 'Unauthorized' };
assert.throws(
  () => sandbox.invoicePostWorker_('/invoice', { orderId: 'SM-TEST', paymentId: 'PAY-TEST' }),
  /HTTP 403/
);
mockStatus = 200;
mockBody = 'not-json';
assert.throws(
  () => sandbox.invoicePostWorker_('/invoice', { orderId: 'SM-TEST', paymentId: 'PAY-TEST' }),
  /invalid JSON/
);

console.log('Invoice module configuration and Worker transport tests passed (11 assertions).');
