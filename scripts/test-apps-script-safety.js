import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
assert.match(source, /ScriptApp\.getService\(\)\.getUrl\(\)/);
assert.doesNotMatch(source, /https:\/\/script\.google\.com\/macros\/s\//);
assert.doesNotMatch(source, /function\s+inspectTestOrder\s*\(/);
assert.match(source, /oi\['Order Line Snapshot JSON'\]\s*!==\s*19/);
assert.match(source, /function\s+inspectBackendConfiguration\s*\(/);
assert.match(source, /function\s+testStaffTelegramNotification\s*\(/);
assert.match(source, /STAFF_TELEGRAM_TEST_STATUS/);
assert.match(source, /staffNotificationTriggerCount/);
assert.match(source, /const STAFF_NOTIFICATION_BATCH_LIMIT = 10/);
assert.doesNotMatch(source, /function\s+generateUniqueOrderId_\s*\(/);
assert.doesNotMatch(source, /generateUniqueOrderId_\s*\(/);
assert.match(source, /setValue\('SENDING'\)/);
assert.match(source, /setValue\('UNKNOWN'\)/);
assert.match(source, /limitReached: attempted >= STAFF_NOTIFICATION_BATCH_LIMIT/);
const packingSource = fs.readFileSync(new URL('../apps-script/Packing.gs', import.meta.url), 'utf8');
assert.match(packingSource, /snapshot && snapshot\.requestKey/);
assert.match(packingSource, /findUniqueOrderByRequestKey_/);
assert.match(packingSource, /Order ID is missing; this order needs manual review before packing/);


// Execute the real notification processor against in-memory sheet doubles only.
const processorStart = source.indexOf('const STAFF_NOTIFICATION_BATCH_LIMIT = 10;');
const processorEnd = source.indexOf('function checkNotificationSetup()', processorStart);
assert.ok(processorStart >= 0 && processorEnd > processorStart);
const processorSource = source.slice(processorStart, processorEnd) +
  '\nthis.processStaffNotifications = processStaffNotifications;';

function makeSheet(headers, dataRows) {
  const values = [headers, ...dataRows];
  return {
    getLastRow: () => values.length,
    getLastColumn: () => headers.length,
    getRange(row, column, rowCount = 1, columnCount = 1) {
      return {
        getDisplayValues() {
          return Array.from({ length: rowCount }, (_, rowOffset) =>
            Array.from({ length: columnCount }, (_, columnOffset) => {
              const value = values[row - 1 + rowOffset]?.[column - 1 + columnOffset];
              return value === null || value === undefined ? '' : String(value);
            })
          );
        },
        setValue(value) {
          if (!values[row - 1]) values[row - 1] = [];
          values[row - 1][column - 1] = value;
        },
      };
    },
    values,
  };
}

const orderHeaders = [
  'Order ID', 'Customer ID', 'Customer Name', 'Telegram/User ID',
  'Products', 'Quantity', 'Subtotal', 'Delivery Fee', 'Total',
  'Address', 'Order Status', 'Order Line Snapshot JSON',
  'Notification Sent', 'Notified At',
];
const orderRows = Array.from({ length: 12 }, (_, index) => [
  'SM-TEST' + String(index + 1).padStart(4, '0'), '', 'Customer ' + (index + 1), '', 'SKU-1', '1',
  '100', '0', '100', 'Address', 'Pending',
  JSON.stringify({ version: 2, requestKey: 'sm-' + String(index + 1).padStart(8, '0'), deliveryMode: 'JP_DOMESTIC_SIZE' }),
  '', '',
]);
const paymentHeaders = [
  'Payment ID', 'Order ID', 'Amount', 'Currency', 'Payment Method',
  'Proof Reference', 'Payment Status', 'Notification Sent', 'Notified At',
];
const ordersSheet = makeSheet(orderHeaders, orderRows);
const paymentsSheet = makeSheet(paymentHeaders, []);
const spreadsheet = {
  getSheetByName(name) {
    return name === 'Orders' ? ordersSheet : name === 'Payments' ? paymentsSheet : null;
  },
};

let telegramCalls = 0;
const sandbox = {
  SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Utilities: { newBlob: value => ({ getBytes: () => Array.from(String(value)).map(ch => ch.charCodeAt(0)) }) },
  Logger: { log: () => {} },
  buildPackingKeyboard_: () => null,
  sendStaffTelegram_: () => {
    telegramCalls++;
    if (telegramCalls === 1) throw new Error('simulated timeout');
    return { message_id: telegramCalls };
  },
};
vm.runInNewContext(processorSource, sandbox);
const firstBatch = sandbox.processStaffNotifications();
assert.equal(firstBatch.attempted, 10);
assert.equal(firstBatch.sent, 9);
assert.equal(firstBatch.unknown, 1);
assert.equal(firstBatch.batchLimit, 10);
assert.equal(ordersSheet.values[1][0], 'SM-TEST0001', 'Auto-generated Order ID must be present');
assert.equal(ordersSheet.values[1][12], 'UNKNOWN');
assert.equal(ordersSheet.values[2][12], 'YES');
assert.equal(ordersSheet.values[11][12], '');
assert.equal(ordersSheet.values[12][12], '');

const secondBatch = sandbox.processStaffNotifications();
assert.equal(secondBatch.attempted, 2);
assert.equal(secondBatch.sent, 2);
assert.equal(secondBatch.unknown, 0);
assert.equal(telegramCalls, 12, 'UNKNOWN row must not be retried and one failure must not stop later rows');
assert.equal(ordersSheet.values[1][0], 'SM-TEST0001', 'Processor must not change the Order ID');
assert.equal(ordersSheet.values[11][12], 'YES');
assert.equal(ordersSheet.values[12][12], 'YES');


// Execute the actual request-key packing helpers with an in-memory Orders sheet.
const packingOptionsStart = packingSource.indexOf('const JP_PACKING_OPTIONS_ =');
const packingBuildStart = packingSource.indexOf('function buildPackingKeyboard_');
const packingBuildEnd = packingSource.indexOf('\nfunction ', packingBuildStart + 10);
const requestFinderStart = packingSource.indexOf('function findUniqueOrderByRequestKey_');
const requestFinderEnd = packingSource.indexOf('\nfunction ', requestFinderStart + 10);
assert.ok(packingOptionsStart >= 0 && packingBuildStart > packingOptionsStart && packingBuildEnd > packingBuildStart);
assert.ok(requestFinderStart >= 0 && requestFinderEnd > requestFinderStart);
const packingTestSource =
  packingSource.slice(packingOptionsStart, packingBuildStart) +
  packingSource.slice(packingBuildStart, packingBuildEnd) +
  packingSource.slice(requestFinderStart, requestFinderEnd) +
  '\nthis.buildPackingKeyboard_ = buildPackingKeyboard_; this.findUniqueOrderByRequestKey_ = findUniqueOrderByRequestKey_;';
const packingFeeStart = packingSource.indexOf('function getDomesticPackingFee_');
const packingFeeEnd = packingSource.indexOf('\\nfunction ', packingFeeStart + 10);
assert.ok(packingFeeStart >= 0 && packingFeeEnd > packingFeeStart);
const packingFeeSource = packingSource.slice(packingFeeStart, packingFeeEnd) +
  '\\nthis.getDomesticPackingFee_ = getDomesticPackingFee_;';
const packingSandbox = {
  Utilities: { newBlob: value => ({ getBytes: () => Array.from(String(value)).map(ch => ch.charCodeAt(0)) }) },
};
vm.runInNewContext(packingFeeSource, packingSandbox);
const domesticHeaders = ['発送元','都道府県','地域','60サイズ(税込)','80サイズ(税込)','100サイズ(税込)','120サイズ(税込)','140サイズ(税込)','160サイズ(税込)','170サイズ(税込)','Currency','レターパックライト（3cm以下・4kg以下）','レターパックプラス（3cm超・4kg以下）'];
function makeRateSheet(rateRows) {
  return { getLastRow: () => rateRows.length + 1, getRange: (row, col, count, width) => ({ getDisplayValues: () => row === 1 ? [domesticHeaders] : rateRows }) };
}
const tokyoRate = ['埼玉県','東京都','関東','658','900','1100','1300','1500','1700','1900','¥','430','600'];
assert.deepEqual(
  JSON.parse(JSON.stringify(packingSandbox.getDomesticPackingFee_(makeRateSheet([tokyoRate]), '埼玉県', '東京都', {feeIndex:3}, '¥'))),
  { fee:658, currency:'¥' },
  'Domestic lookup must match H+I and ignore J=関東',
);
assert.throws(
  () => packingSandbox.getDomesticPackingFee_(makeRateSheet([tokyoRate, ['埼玉県','東京都','別地域','658','900','1100','1300','1500','1700','1900','¥','430','600']]), '埼玉県', '東京都', {feeIndex:3}, '¥'),
  /Duplicate domestic rate rows/,
  'Duplicate H+I rows must fail safely',
);
assert.throws(
  () => packingSandbox.getDomesticPackingFee_(makeRateSheet([tokyoRate]), '埼玉県', '東京都', {feeIndex:3}, 'Ks'),
  /currency does not match/,
);
vm.runInNewContext(packingTestSource, packingSandbox);
const pendingDomesticSnapshot = JSON.stringify({
  version: 2,
  requestKey: 'sm-12345678',
  deliveryMode: 'JP_DOMESTIC_SIZE',
  lines: [],
});
const pendingKeyboard = packingSandbox.buildPackingKeyboard_('', pendingDomesticSnapshot);
assert.ok(pendingKeyboard.flat().some(button => button.callback_data === 'pack:sm-12345678:60'));
assert.equal(packingSandbox.buildPackingKeyboard_('', JSON.stringify({ version: 2, deliveryMode: 'JP_DOMESTIC_SIZE' })), null);

const snapshotRows = [
  [JSON.stringify({ requestKey: 'sm-12345678' })],
  [JSON.stringify({ requestKey: 'sm-87654321' })],
];
const snapshotSheet = {
  getLastRow: () => 3,
  getRange: () => ({ getDisplayValues: () => snapshotRows }),
};
assert.equal(packingSandbox.findUniqueOrderByRequestKey_(snapshotSheet, 'sm-12345678', { 'Order Line Snapshot JSON': 0 }), 2);
assert.throws(
  () => packingSandbox.findUniqueOrderByRequestKey_(
    { getLastRow: () => 3, getRange: () => ({ getDisplayValues: () => [snapshotRows[0], snapshotRows[0]] }) },
    'sm-12345678',
    { 'Order Line Snapshot JSON': 0 },
  ),
  /must match exactly one Orders row/,
);

console.log('Apps Script deployment and invoice safety checks passed (17 static assertions plus in-memory notification and packing simulations).');
