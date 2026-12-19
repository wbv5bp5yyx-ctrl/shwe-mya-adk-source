import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
const start = source.indexOf('function handleMetaPaymentProof_(payload) {');
const end = source.indexOf('function handleMetaMessengerActivity_(payload)', start);
assert.ok(start >= 0 && end > start, 'payment-proof handler boundaries must exist');
const handler = source.slice(start, end);
assert.ok(!handler.includes('DriveApp'), 'payment screenshots must not use Drive');
assert.ok(!handler.includes('createFile('), 'payment screenshots must not create Drive files');
assert.ok(handler.includes('sendTelegramPhoto_(blob, caption)'), 'image must be forwarded directly to Telegram');
assert.match(handler, /if \(!\/\^\\d\{5,30\}\$\/.test\(psid\)\)/, 'Messenger PSID must be validated as digits');
assert.ok(handler.includes('TELEGRAM_MESSAGE_ID:'), 'Telegram message reference should be linked to the payment row');
assert.ok(handler.includes('proofSavedToDrive: false'), 'handler must explicitly report no Drive copy');
assert.ok(handler.includes('Screenshot alone is not payment confirmation.'), 'screenshot must not confirm payment');
assert.ok(source.includes('Payment-proof Drive cleanup disabled.'), 'legacy cleanup trigger must be harmless');
assert.ok(source.includes('DriveApp.getFileById(fileId)'), 'product image retrieval from Drive must remain available');
new Function(source);
console.log('Payment-proof direct Telegram / no-Drive static checks passed (9 assertions).');
