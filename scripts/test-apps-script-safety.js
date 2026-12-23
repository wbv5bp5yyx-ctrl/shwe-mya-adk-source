import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
assert.match(source, /ScriptApp\.getService\(\)\.getUrl\(\)/);
assert.doesNotMatch(source, /https:\/\/script\.google\.com\/macros\/s\//);
assert.doesNotMatch(source, /function\s+inspectTestOrder\s*\(/);
assert.match(source, /oi\['Order Line Snapshot JSON'\]\s*!==\s*19/);
assert.match(source, /function\\s+inspectBackendConfiguration\\s*\\(/);
assert.match(source, /function\\s+testStaffTelegramNotification\\s*\\(/);
assert.match(source, /STAFF_TELEGRAM_TEST_STATUS/);
assert.match(source, /staffNotificationTriggerCount/);
assert.match(source, /const STAFF_NOTIFICATION_BATCH_LIMIT = 10/);
assert.match(source, /setValue\('SENDING'\)/);
assert.match(source, /setValue\('UNKNOWN'\)/);
assert.match(source, /limitReached: attempted >= STAFF_NOTIFICATION_BATCH_LIMIT/);
assert.match(source, /continuing with the next sheet/);
console.log('Apps Script deployment and invoice safety checks passed (13 assertions).');
