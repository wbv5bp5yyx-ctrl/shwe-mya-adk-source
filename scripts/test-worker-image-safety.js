import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../workers/shwe-mya-invoice/worker.js', import.meta.url), 'utf8');
assert.match(source, /url\.pathname === "\/send-product-image"\s*\? env\.BOTPRESS_IMAGE_API_KEY/);
assert.match(source, /event:'get_test_recipient_psid'/);
assert.match(source, /const psid = String\(recipient\.data\.psid\)\.trim\(\)/);
assert.doesNotMatch(source, /requestData\s*&&\s*requestData\.psid/);
assert.match(source, /event:'get_product_image_data', sku:sku/);
assert.match(source, /product-image-delivery\//);
assert.match(source, /url\.searchParams\.get\("X-Api-Key"\)/);
new Function(source.replace('export default {', 'return {'));
console.log('Worker image endpoint safety checks passed (7 assertions).');
