import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'workers/shwe-mya-invoice/worker.js'), 'utf8');
const worker = new Function('fetch', source.replace('export default {', 'return {'))(mockFetch);
const scriptUrl = 'https://apps-script.synthetic.test/exec';
let invoice;
let authorized = true;
let sendMode = 'success';
const calls = { app: 0, upload: 0, send: 0, render: 0 };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
async function mockFetch(url, init = {}) {
  const target = String(url);
  if (target === scriptUrl) {
    calls.app++;
    const body = JSON.parse(init.body || '{}');
    assert.equal(body.event, 'get_verified_invoice_data');
    assert.equal(body.secret, 'synthetic-secret');
    if (!authorized) return json({ success: false, authorized: false, reason: 'order_or_payment_not_confirmed' });
    assert.equal(body.orderId, invoice.orderId);
    assert.equal(body.paymentId, invoice.paymentId);
    return json({ success: true, authorized: true, invoice });
  }
  if (target.startsWith('https://graph.facebook.com/')) {
    if (target.includes('/me?fields=id,name')) return json({ id: 'SYNTHETIC_PAGE', name: 'Shwe & Mya Test' });
    if (target.includes('/me/permissions')) return json({ data: [{ permission: 'pages_messaging', status: 'granted' }] });
    if (target.includes('/debug_token')) return json({ data: { is_valid: true, scopes: ['pages_messaging'] } });
    if (target.includes('/me/message_attachments')) { calls.upload++; return json({ attachment_id: 'SYNTHETIC_ATTACHMENT' }); }
    if (target.includes('/me/messages')) {
      calls.send++;
      return sendMode === 'unknown'
        ? json({ error: { message: 'Synthetic uncertain send' } }, 500)
        : json({ message_id: 'SYNTHETIC_META_MESSAGE_ID' });
    }
  }
  return json({ error: 'Unexpected synthetic fetch', target }, 500);
}

class FakeBucket {
  constructor() { this.objects = new Map(); this.sequence = 0; }
  async head(key) {
    const x = this.objects.get(key);
    return x ? { customMetadata: x.meta, size: x.size, etag: x.etag } : null;
  }
  async get(key) {
    const x = this.objects.get(key);
    if (!x) return null;
    return {
      etag: x.etag,
      customMetadata: x.meta,
      async json() { return JSON.parse(String(x.value)); },
      async arrayBuffer() {
        if (x.value instanceof ArrayBuffer) return x.value;
        if (x.value instanceof Uint8Array) return x.value.buffer.slice(x.value.byteOffset, x.value.byteOffset + x.value.byteLength);
        return new TextEncoder().encode(String(x.value)).buffer;
      }
    };
  }
  async put(key, value, options = {}) {
    const old = this.objects.get(key);
    if (options.onlyIf?.etagDoesNotMatch === '*' && old) return null;
    if (options.onlyIf?.etagMatches && (!old || old.etag !== options.onlyIf.etagMatches)) return null;
    let stored = value;
    if (value instanceof Blob) stored = new Uint8Array(await value.arrayBuffer());
    else if (value instanceof ArrayBuffer) stored = new Uint8Array(value);
    else if (value instanceof Uint8Array) stored = new Uint8Array(value);
    const etag = 'synthetic-' + (++this.sequence);
    const size = typeof stored === 'string' ? new TextEncoder().encode(stored).byteLength : stored.byteLength;
    this.objects.set(key, { value: stored, etag, size, meta: options.customMetadata || {} });
    return { etag };
  }
}

function fixture(overrides = {}) {
  return {
    invoiceNumber: 'INV-SM-SYNTHETIC-01', orderId: 'SM-SYNTHETIC-01', paymentId: 'PAY-SYNTHETIC-01',
    paymentStatus: 'Paid', verifiedBy: 'Synthetic Staff', verifiedAt: new Date().toISOString(),
    customerName: 'Synthetic Customer', phone: '0900000000', address: 'Synthetic Address',
    currency: 'Ks', createdAt: '2026-12-19T08:00:00.000Z', deliveryFee: 100,
    items: [{ name: 'Synthetic Item', quantity: 2, unitPrice: 500 }],
    psid: '123456789012345', lastCustomerMessageAt: new Date(Date.now() - 60_000).toISOString(),
    snapshotCapturedAt: '2026-12-19T08:00:00.000Z', ...overrides
  };
}
function environment(bucket) {
  return {
    APPS_SCRIPT_EXEC_URL: scriptUrl, APPS_SCRIPT_WEBHOOK_SECRET: 'synthetic-secret',
    PAGE_ACCESS_TOKEN: 'synthetic-page-token', META_APP_ID: 'synthetic-app', META_APP_SECRET: 'synthetic-secret',
    BROWSER: { async quickAction(action, options) {
      assert.equal(action, 'pdf');
      assert.match(options.html, /SHWE &amp; MYA/);
      if (options.html.includes('Synthetic Customer')) assert.match(options.html, /Synthetic Item/);
      calls.render++;
      return new Response(Buffer.from('%PDF-1.4 synthetic'), { status: 200 });
    } },
    INVOICE_BUCKET: bucket
  };
}
async function invoke(pathname, body, env, apiKey = 'synthetic-secret') {
  const req = new Request('https://worker.synthetic.test' + pathname, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
    body: JSON.stringify(body)
  });
  const res = await worker.fetch(req, env);
  return { status: res.status, body: await res.json() };
}

invoice = fixture();
const bucket = new FakeBucket();
const env = environment(bucket);
const generated = await invoke('/invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(generated.status, 200);
assert.equal(generated.body.success, true);
assert.equal(generated.body.alreadyExists, false);
const meta = await bucket.head('invoices/' + invoice.invoiceNumber + '.pdf');
assert.equal(meta.customMetadata.orderId, invoice.orderId);
assert.equal(meta.customMetadata.paymentId, invoice.paymentId);
assert.equal(meta.customMetadata.snapshotCapturedAt, invoice.snapshotCapturedAt);
assert.equal(meta.customMetadata.paymentStatus, 'PAID');

const renderCount = calls.render;
const generatedAgain = await invoke('/invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(generatedAgain.status, 200);
assert.equal(generatedAgain.body.alreadyExists, true);
assert.equal(calls.render, renderCount);

const sent = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(sent.status, 200);
assert.equal(sent.body.status, 'sent');
assert.equal(calls.upload, 1);
assert.equal(calls.send, 1);
const duplicate = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(duplicate.status, 200);
assert.equal(duplicate.body.alreadySent, true);
assert.equal(calls.send, 1);

authorized = false;
const denied = await invoke('/invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(denied.status, 403);
assert.equal(denied.body.reason, 'order_or_payment_not_confirmed');
authorized = true;

invoice = fixture({ invoiceNumber: 'INV-SM-EXPIRED', orderId: 'SM-EXPIRED', paymentId: 'PAY-EXPIRED',
  lastCustomerMessageAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() });
const expired = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(expired.status, 403);
assert.match(expired.body.error, /24-hour messaging window has expired/);

invoice = fixture({ invoiceNumber: 'INV-SM-NO-PSID', orderId: 'SM-NO-PSID', paymentId: 'PAY-NO-PSID', psid: '' });
const noPsid = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, env);
assert.equal(noPsid.status, 409);
assert.match(noPsid.body.error, /verified Messenger PSID/);

invoice = fixture({ invoiceNumber: 'INV-SM-UNCERTAIN', orderId: 'SM-UNCERTAIN', paymentId: 'PAY-UNCERTAIN' });
const uncertainBucket = new FakeBucket();
const uncertainEnv = environment(uncertainBucket);
await invoke('/invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, uncertainEnv);
sendMode = 'unknown';
const uncertain = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, uncertainEnv);
assert.equal(uncertain.status, 502);
assert.equal(uncertain.body.status, 'unknown');
const blockedRetry = await invoke('/send-invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, uncertainEnv);
assert.equal(blockedRetry.status, 409);
assert.equal(blockedRetry.body.status, 'unknown');
sendMode = 'success';

const unauthorized = await invoke('/invoice', { orderId: invoice.orderId, paymentId: invoice.paymentId }, uncertainEnv, 'wrong-secret');
assert.equal(unauthorized.status, 401);

console.log('Synthetic Worker invoice E2E passed (PDF storage, trusted verification, duplicate protection, 24-hour window, PSID and uncertain-send checks). No external APIs or live customer data were used.');
