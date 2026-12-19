/*
 * Shwe & Mya — Cloudflare Worker patch for a signed, read-only order diagnostic.
 *
 * Add these helpers to the existing shwe-mya-invoice Worker.
 * Add the router changes shown in docs/READONLY-ORDER-DIAGNOSTIC.md.
 *
 * Required new Worker secret:
 *   BOTPRESS_READONLY_DIAGNOSTIC_API_KEY
 *
 * Existing bindings reused internally:
 *   APPS_SCRIPT_EXEC_URL
 *   APPS_SCRIPT_WEBHOOK_SECRET
 *
 * Never reuse BOTPRESS_IMAGE_API_KEY for this endpoint.
 */

async function readOnlyDiagnosticHmacHex_(message, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message)
  );
  return Array.from(new Uint8Array(signature))
    .map(function (value) { return value.toString(16).padStart(2, '0'); })
    .join('');
}

function readOnlyDiagnosticCanonical_(timestamp, psid, phone, sku, quantity, deliveryDate) {
  return [
    'shwe-mya-readonly-order-diagnostic-v1',
    String(timestamp),
    String(psid),
    String(phone),
    String(sku),
    String(quantity),
    String(deliveryDate)
  ].join('\n');
}

function normalizeReadOnlyDiagnosticPhone_(value) {
  return String(value || '').replace(/\D/g, '');
}

async function handleReadOnlyOrderDiagnostic_(env, data) {
  const psid = String(data && data.psid || '').trim();
  const phone = normalizeReadOnlyDiagnosticPhone_(data && data.phone);
  const sku = String(data && data.sku || '').trim().toUpperCase();
  const quantity = Number(data && data.quantity);
  const deliveryDate = String(data && data.deliveryDate || '').trim();

  if (!/^\d{5,30}$/.test(psid)) {
    return { status: 400, body: { success: false, reason: 'invalid_psid' } };
  }
  if (!/^SM-\d{3}$/.test(sku)) {
    return { status: 400, body: { success: false, reason: 'invalid_sku' } };
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) {
    return { status: 400, body: { success: false, reason: 'invalid_quantity' } };
  }
  if (phone && !/^\d{7,18}$/.test(phone)) {
    return { status: 400, body: { success: false, reason: 'invalid_phone' } };
  }
  if (deliveryDate.length > 40 || /[\r\n]/.test(deliveryDate)) {
    return { status: 400, body: { success: false, reason: 'invalid_delivery_date' } };
  }
  if (!env.APPS_SCRIPT_EXEC_URL || !env.APPS_SCRIPT_WEBHOOK_SECRET) {
    return { status: 503, body: { success: false, reason: 'apps_script_relay_not_configured' } };
  }

  const timestamp = Date.now();
  const canonical = readOnlyDiagnosticCanonical_(
    timestamp, psid, phone, sku, quantity, deliveryDate
  );
  const signature = await readOnlyDiagnosticHmacHex_(
    canonical,
    env.APPS_SCRIPT_WEBHOOK_SECRET
  );

  let response;
  try {
    response = await fetch(env.APPS_SCRIPT_EXEC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        event: 'read_only_order_diagnostic',
        timestamp: timestamp,
        psid: psid,
        phone: phone,
        sku: sku,
        quantity: quantity,
        deliveryDate: deliveryDate,
        signature: signature
      })
    });
  } catch (_) {
    return { status: 502, body: { success: false, reason: 'apps_script_request_failed' } };
  }

  let result;
  try {
    result = await response.json();
  } catch (_) {
    return { status: 502, body: { success: false, reason: 'apps_script_invalid_json' } };
  }

  if (!response.ok || !result || result.success !== true ||
      result.event !== 'read_only_order_diagnostic') {
    return { status: 502, body: { success: false, reason: 'apps_script_diagnostic_not_confirmed' } };
  }

  // The raw PSID, phone number and request signature are never returned.
  return {
    status: 200,
    body: {
      success: true,
      event: 'read_only_order_diagnostic',
      readOnly: true,
      headerCheck: result.headerCheck || null,
      psidCheck: result.psidCheck || null,
      orderSearch: result.orderSearch || null
    }
  };
}
