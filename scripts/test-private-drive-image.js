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

function makeFixture(options = {}) {
  const headers = [
    'SKU', 'Product Name', 'Description', 'Category', 'Size/Color',
    'Retail Price', 'Wholesale Price', 'Promotion', 'Stock', 'Image URL',
    'Weight(Kg)', 'Currency', 'Expire Date'
  ];
  const imageUrl = options.imageUrl ?? 'https://drive.google.com/file/d/abcdefghijklmnop12345/view';
  const row = [
    'SKU-01', 'Test Product', 'Description', 'Category', 'Default',
    '1000', '500', 'No', '5', imageUrl, '0.5', 'Ks', ''
  ];
  const display = row.map(String);
  const products = new FakeSheet(headers, [{raw:row,display}]);
  const file = {
    isTrashed: () => false,
    getMimeType: () => options.mimeType ?? 'image/png',
    getSize: () => options.size ?? 3,
    getName: () => 'private-product-image.png',
    getBlob: () => ({getBytes: () => [1,2,3]})
  };
  const props = {getProperty: key => key === 'APPS_SCRIPT_WEBHOOK_SECRET' ? 'test-secret' : null};
  const cacheValues = new Map([['META_LAST_ACTIVITY_123456789012345', String(Date.parse('2026-12-19T05:30:00.000Z'))]]);
  const sandbox = {
    PropertiesService: {getScriptProperties: () => props},
    SpreadsheetApp: {getActiveSpreadsheet: () => ({getSheetByName: name => name === 'Products' ? products : null})},
    DriveApp: {getFileById: id => {
      if (id !== 'abcdefghijklmnop12345') throw new Error('not found');
      return file;
    }},
    Utilities: {base64Encode: bytes => Buffer.from(bytes).toString('base64')},
    CacheService: {getScriptCache: () => ({get: key => cacheValues.get(key) || null})},
    Buffer, Date, JSON, Math, Number, String, Array, Object, RegExp, isFinite
  };
  const source = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  vm.runInNewContext(source, sandbox);
  return {image: sandbox.getProductImageData_, activity: sandbox.getMessengerActivity_, products, file};
}

const fixture = makeFixture();
const image = JSON.parse(JSON.stringify(fixture.image({secret:'test-secret',sku:'SKU-01'})));
assert.equal(image.success, true);
assert.equal(image.authorized, true);
assert.equal(image.mimeType, 'image/png');
assert.equal(image.byteLength, 3);
assert.equal(image.base64, 'AQID');
assert.equal(JSON.parse(JSON.stringify(fixture.image({secret:'bad',sku:'SKU-01'}))).reason, 'unauthorized');
assert.equal(JSON.parse(JSON.stringify(makeFixture({mimeType:'application/pdf'}).image({secret:'test-secret',sku:'SKU-01'}))).reason, 'unsupported_image_type');
assert.equal(JSON.parse(JSON.stringify(makeFixture({imageUrl:'https://example.com/image.png'}).image({secret:'test-secret',sku:'SKU-01'}))).reason, 'image_url_not_google_drive');
assert.equal(JSON.parse(JSON.stringify(makeFixture({size:5*1024*1024}).image({secret:'test-secret',sku:'SKU-01'}))).reason, 'image_too_large');
assert.equal(JSON.parse(JSON.stringify(fixture.activity({secret:'test-secret',psid:'123456789012345'}))).lastCustomerMessageAt, '2026-12-19T05:30:00.000Z');
assert.equal(JSON.parse(JSON.stringify(fixture.activity({secret:'test-secret',psid:'999999999999999'}))).reason, 'activity_not_found_or_expired');

const duplicate = makeFixture();
const row = [...duplicate.products.raw[1]];
duplicate.products.raw.push(row);
duplicate.products.display.push([...duplicate.products.display[1]]);
assert.equal(JSON.parse(JSON.stringify(duplicate.image({secret:'test-secret',sku:'SKU-01'}))).reason, 'sku_not_unique');

console.log('Private Drive image retrieval tests passed (12 assertions).');
