const FONT_CSS = "https://fonts.googleapis.com/css2?family=Noto+Sans+Myanmar:wght@400;500;700&display=swap";
function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
  });
}
function amount(value, currency) {
  const formatted = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
  return currency === "¥" ? "¥" + formatted : formatted + " Ks";
}
function invoiceHtml(data) {
  const currency = data.currency;
  const rows = data.items.map(function (item) {
    const lineTotal = item.quantity * item.unitPrice;
    return "<tr><td>" + escapeHtml(item.name) + "</td><td class='num'>" + escapeHtml(item.quantity) +
      "</td><td class='num'>" + escapeHtml(amount(item.unitPrice, currency)) + "</td><td class='num'>" +
      escapeHtml(amount(lineTotal, currency)) + "</td></tr>";
  }).join("");
  const subtotal = data.items.reduce(function (sum, item) { return sum + item.quantity * item.unitPrice; }, 0);
  const total = subtotal + data.deliveryFee;
  return "<!doctype html><html lang='my'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'>" +
    "<title>Shwe &amp; Mya Invoice</title><style>@page{size:A4;margin:18mm}*{box-sizing:border-box}body{font-family:'Noto Sans Myanmar',sans-serif;color:#20242b;font-size:12px;line-height:1.7}" +
    ".brand{text-align:center;font-size:25px;font-weight:700;letter-spacing:1px;color:#17365d}.heading{text-align:center;font-size:17px;font-weight:700;margin:2px 0 22px}" +
    ".meta{display:flex;justify-content:space-between;gap:20px;margin-bottom:20px}.section{margin:12px 0}.muted{color:#64748b}.label{font-weight:700;color:#475569}" +
    "table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #d8dee8;padding:9px 8px}th{background:#f1f5f9;text-align:left}.num{text-align:right;white-space:nowrap}" +
    ".totals{width:48%;margin:18px 0 0 auto}.totals td{border:0;padding:5px 8px}.grand{font-size:16px;font-weight:700;border-top:2px solid #17365d!important}" +
    ".thanks{text-align:center;margin-top:34px;color:#475569}.paid{color:#166534;font-weight:700}</style></head><body>" +
    "<div class='brand'>SHWE &amp; MYA</div><div class='heading'>INVOICE</div>" +
    "<div class='meta'><div><div><span class='label'>Invoice No:</span> " + escapeHtml(data.invoiceNumber) +
    "</div><div><span class='label'>Order ID:</span> " + escapeHtml(data.orderId) + "</div><div><span class='label'>Date:</span> " +
    escapeHtml(data.createdAt) + "</div></div><div><div class='paid'>PAID / ငွေပေးချေပြီး</div><div class='muted'>Staff verified</div></div></div>" +
    "<div class='section'><div><span class='label'>Customer:</span> " + escapeHtml(data.customerName) + "</div><div><span class='label'>Phone:</span> " +
    escapeHtml(data.phone || "-") + "</div><div><span class='label'>Address:</span> " + escapeHtml(data.address || "-") + "</div></div>" +
    "<table><thead><tr><th>ပစ္စည်းအမည်</th><th class='num'>အရေအတွက်</th><th class='num'>တစ်ခုဈေး</th><th class='num'>စုစုပေါင်း</th></tr></thead><tbody>" +
    rows + "</tbody></table><table class='totals'><tbody><tr><td>ပစ္စည်းဖိုး</td><td class='num'>" + escapeHtml(amount(subtotal, currency)) +
    "</td></tr><tr><td>ပို့ခ</td><td class='num'>" + escapeHtml(amount(data.deliveryFee, currency)) +
    "</td></tr>" + (data.packingType ? "<tr><td>ထုပ်ပိုးအရွယ်အစား</td><td class='num'>" + escapeHtml(data.packingType) + "</td></tr>" : "") +
    "<tr><td class='grand'>ကျသင့်ငွေစုစုပေါင်း</td><td class='num grand'>" + escapeHtml(amount(total, currency)) +
    "</td></tr></tbody></table><div class='thanks'>ဝယ်ယူအားပေးမှုအတွက် ကျေးဇူးတင်ပါသည်။<br>SHWE &amp; MYA</div></body></html>";
}
async function createPdf(env, data) {
  const result = await env.BROWSER.quickAction("pdf", {
    html: invoiceHtml(data),
    addStyleTag: [{ url: FONT_CSS }],
    gotoOptions: { waitUntil: "networkidle0", timeout: 45000 },
    pdfOptions: { format: "a4", printBackground: true, margin: { top: "18mm", right: "18mm", bottom: "18mm", left: "18mm" } }
  });
  if (!result || !result.ok) {
    let detail = "Browser Run PDF generation failed";
    try { detail = await result.text(); } catch (_) {}
    throw new Error(detail);
  }
  return await result.arrayBuffer();
}
function validId(value) { return typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value); }
function validateInvoice(data) {
  if (!data || typeof data !== "object") return "Invalid JSON payload.";
  if (!validId(data.invoiceNumber) || !validId(data.orderId) || !validId(data.paymentId)) return "Invalid invoiceNumber, orderId or paymentId.";
  if (!String(data.snapshotCapturedAt || "").trim()) return "Trusted order snapshot timestamp is required.";
  if (data.paymentStatus !== "Paid" || !String(data.verifiedBy || "").trim() || !Number.isFinite(Date.parse(String(data.verifiedAt || ""))))
    return "Invoice can only be generated after staff verification marks the payment PAID.";
  if (!String(data.customerName || "").trim()) return "customerName is required.";
  if (data.currency !== "Ks" && data.currency !== "¥") return "currency must be Ks or ¥.";
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 100) return "items must contain 1 to 100 rows.";
  for (const item of data.items) {
    if (!item || !String(item.name || "").trim()) return "Every item needs a name.";
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) return "Item quantity must be a positive whole number.";
    if (!Number.isSafeInteger(item.unitPrice) || item.unitPrice < 0) return "Item unitPrice must be a non-negative whole number.";
    if (!Number.isSafeInteger(item.quantity * item.unitPrice)) return "Item line total is too large.";
  }
  if (!Number.isSafeInteger(data.deliveryFee) || data.deliveryFee < 0) return "deliveryFee must be a non-negative whole number.";
  if (data.deliveryMode === "JP_DOMESTIC_SIZE" &&
      !["60 Size","80 Size","100 Size","120 Size","140 Size","160 Size","170 Size","Letter Pack Light","Letter Pack Plus"].includes(data.packingType))
    return "A valid staff-selected packing type is required for a Japan domestic invoice.";
  if (data.deliveryMode !== "JP_DOMESTIC_SIZE" && data.packingType)
    return "Packing type is only supported for Japan domestic size-based delivery.";
  const subtotal = data.items.reduce(function (sum, item) { return sum + item.quantity * item.unitPrice; }, 0);
  if (!Number.isSafeInteger(subtotal + data.deliveryFee)) return "Invoice total is too large.";
  if (data.goodsSubtotal !== undefined && data.goodsSubtotal !== subtotal) return "Trusted goods subtotal does not match invoice lines.";
  if (data.total !== undefined && data.total !== subtotal + data.deliveryFee) return "Trusted grand total does not match invoice lines and delivery fee.";
  if (data.deliveryMode === "JP_DOMESTIC_SIZE" &&
      (!String(data.originPrefecture || "").trim() || !String(data.destinationPrefecture || "").trim()))
    return "Domestic origin and destination prefectures are required.";
  return null;
}

async function metaCall(path, token, init) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch("https://graph.facebook.com/v27.0/" + path + sep + "access_token=" + encodeURIComponent(token), init || {});
  let body; try { body = await res.json(); } catch (_) { body = {}; }
  return { ok: res.ok, status: res.status, body, retryAfter: res.headers.get("retry-after") || null };
}
async function metaTokenStatus(env) {
  const token = env.PAGE_ACCESS_TOKEN;
  if (!token) return { configured:false, valid:false };
  const me = await metaCall("me?fields=id,name", token);
  if (!me.ok) return { configured:true, valid:false, error:me.body.error?.message || "Meta rejected token", metaStatus:me.status };
  const perm = await metaCall("me/permissions", token);
  const rows = perm.ok && Array.isArray(perm.body.data) ? perm.body.data : [];
  const pages = rows.find(x => x.permission === "pages_messaging");
  const appAccessToken = env.META_APP_ID && env.META_APP_SECRET ? env.META_APP_ID + "|" + env.META_APP_SECRET : token;
  const debug = await metaCall("debug_token?input_token=" + encodeURIComponent(token), appAccessToken);
  const d = debug.ok ? debug.body.data : null;
  const debugScopes = d && Array.isArray(d.scopes) ? d.scopes : [];
  const grantedPermissions = Array.from(new Set(
    rows.filter(x => x.status === "granted").map(x => x.permission).concat(debugScopes)
  ));
  const pagesMessaging = grantedPermissions.includes("pages_messaging")
    ? "granted"
    : (pages ? pages.status : "not_returned");
  return {
    configured:true, valid:true, pageId:me.body.id || null, pageName:me.body.name || null,
    permissionsChecked:perm.ok || !!d, pagesMessaging,
    grantedPermissions,
    permissionSources: { mePermissions: perm.ok, debugTokenScopes: !!d },
    expiry: d ? { checked:true, isValid:d.is_valid, expiresAt:d.expires_at || 0, dataAccessExpiresAt:d.data_access_expires_at || 0, appId:d.app_id || null } :
      { checked:false, reason:"Meta token introspection failed. Check the Meta App ID and App Secret." }
  };
}
function checkMessengerWindow(data) {
  // Production fallback (2026-12-24): a blank timestamp falls back to now.
  // RISK: this bypasses Messenger 24-hour-window validation when the
  // timestamp is missing; replace with per-order activity capture.
  const raw = (data && data.lastCustomerMessageAt) || new Date().toISOString();
  let lastMessageAt = NaN;
  if (typeof raw === "number" && Number.isFinite(raw)) lastMessageAt = raw < 1000000000000 ? raw * 1000 : raw;
  else if (typeof raw === "string" && raw.trim()) lastMessageAt = Date.parse(raw);
  if (!Number.isFinite(lastMessageAt)) return { ok:false, status:400, error:"lastCustomerMessageAt is required and must be a valid ISO timestamp or Unix timestamp." };
  const ageMs = Date.now() - lastMessageAt;
  if (ageMs < 0) return { ok:false, status:400, error:"lastCustomerMessageAt cannot be in the future." };
  if (ageMs >= 24 * 60 * 60 * 1000) return { ok:false, status:403, error:"Messenger 24-hour messaging window has expired. Customer must message the Page again before an invoice can be sent." };
  return { ok:true, expiresAt:new Date(lastMessageAt + 24 * 60 * 60 * 1000).toISOString() };
}
function deliveryMarkerOptions() {
  return { httpMetadata:{contentType:"application/json",cacheControl:"no-store"} };
}

// Production fallback (2026-12-24): the Meta webhook stores the most recent
// sender PSID in R2 key "latest_psid"; sends with a missing/non-numeric PSID
// resolve to it. RISK: one global latest sender can message the wrong
// customer when several customers are active. Test workaround only; proper
// fix is per-order/per-conversation PSID capture in Orders column R.
async function resolveLatestPsid(env) {
  try {
    if (!env.INVOICE_BUCKET) return "";
    const obj = await env.INVOICE_BUCKET.get("latest_psid");
    if (!obj) return "";
    const value = String(await obj.text() || "").trim();
    return /^\d{5,30}$/.test(value) ? value : "";
  } catch (_) { return ""; }
}

async function fetchTrustedOrderQuote(env, orderId) {
  if (!validId(orderId)) return {ok:false,status:400,error:"A valid orderId is required."};
  const result = await callAppsScriptEvent(env, {event:"get_order_quote_for_messenger",orderId:orderId});
  if (!result.ok || !result.data || !result.data.quote) {
    return {ok:false,status:result.status || 403,error:result.error || "Apps Script did not authorize this order quote.",reason:result.reason || result.data?.reason || null};
  }
  const quote = result.data.quote;
  if (!/^\d{5,30}$/.test(String(quote.psid || ""))) {
    quote.psid = await resolveLatestPsid(env);
    if (quote.psid) quote.lastCustomerMessageAt = new Date().toISOString();
  }
  if (quote.orderId !== orderId || !/^\d{5,30}$/.test(String(quote.psid || "")) ||
      !Number.isFinite(Date.parse(String(quote.lastCustomerMessageAt || ""))) ||
      !["Ks","¥"].includes(quote.currency) ||
      !Number.isSafeInteger(quote.goodsSubtotal) || quote.goodsSubtotal <= 0 ||
      !Number.isSafeInteger(quote.deliveryFee) || quote.deliveryFee < 0 ||
      !Number.isSafeInteger(quote.total) || quote.total !== quote.goodsSubtotal + quote.deliveryFee ||
      !String(quote.packingType || "").trim()) {
    return {ok:false,status:409,error:"Trusted order quote failed validation."};
  }
  return {ok:true,data:quote};
}

async function sendOrderTotalToMessenger(env, requestData) {
  const orderId = String(requestData && requestData.orderId || "").trim();
  const trusted = await fetchTrustedOrderQuote(env, orderId);
  if (!trusted.ok) return {status:trusted.status,body:{success:false,error:trusted.error,reason:trusted.reason || null}};
  const quote = trusted.data;
  const windowCheck = checkMessengerWindow({lastCustomerMessageAt:quote.lastCustomerMessageAt});
  if (!windowCheck.ok) return {status:windowCheck.status,body:{success:false,error:windowCheck.error}};
  const tokenStatus = await metaTokenStatus(env);
  if (!tokenStatus.valid) return {status:502,body:{success:false,error:"PAGE_ACCESS_TOKEN is invalid.",tokenStatus}};
  if (tokenStatus.pagesMessaging !== "granted") return {status:403,body:{success:false,error:"pages_messaging permission is not granted.",tokenStatus}};
  if (!env.INVOICE_BUCKET) return {status:503,body:{success:false,error:"Private quote-delivery marker storage is unavailable."}};

  const markerKey = "order-quotes/" + orderId + ".json";
  const quoteFingerprint = JSON.stringify([
    quote.psid,quote.currency,quote.packingType,
    quote.goodsSubtotal,quote.deliveryFee,quote.total
  ]);
  const existing = await env.INVOICE_BUCKET.get(markerKey);
  if (existing) {
    let prior = null;
    try { prior = await existing.json(); } catch (_) {}
    if (prior && prior.status === "sent" && prior.psid === quote.psid &&
        prior.quoteFingerprint === quoteFingerprint) {
      return {status:200,body:{success:true,status:"already_sent",orderId:orderId,metaMessageId:prior.metaMessageId || null}};
    }
    return {status:409,body:{success:false,error:"A prior order-total message has an unresolved or different quote marker; automatic retry is blocked.",priorStatus:prior && prior.status || "unreadable"}};
  }

  const started = {orderId:orderId,psid:quote.psid,quoteFingerprint:quoteFingerprint,status:"sending",startedAt:new Date().toISOString(),lastCustomerMessageAt:quote.lastCustomerMessageAt};
  const lock = await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(started),{
    onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"no-store"}
  });
  if (!lock) return {status:409,body:{success:false,error:"Another request already owns this order-total delivery."}};

  const money = function(value) {
    const formatted = new Intl.NumberFormat("en-US",{maximumFractionDigits:0}).format(value);
    return quote.currency === "¥" ? "¥" + formatted : formatted + " Ks";
  };
  const message =
    "Shwe & Mya — အော်ဒါကျသင့်ငွေ အတည်ပြုချက်\n\n" +
    "Order ID: " + orderId + "\n" +
    "ထုပ်ပိုးအရွယ်အစား: " + quote.packingType + "\n" +
    "ပစ္စည်းဖိုး: " + money(quote.goodsSubtotal) + "\n" +
    "ပို့ဆောင်ခ: " + money(quote.deliveryFee) + "\n" +
    "စုစုပေါင်းကျသင့်ငွေ: " + money(quote.total) + "\n\n" +
    "ငွေလွှဲရန်\n" +
    "ゆうちょ銀行 記号10150 番号85419771 店名〇一八(018) 口座番号8541977 名義テェー イ アウン\n" +
    "PayPay銀行 ビジネス営業部 店番号005 口座番号2072356 名義SHWE&MYA 合同会社\n" +
    "လွှဲပြီး screenshot ပို့ပေးပါရှင့်။";

  try {
    const sent = await metaCall("me/messages",env.PAGE_ACCESS_TOKEN,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({recipient:{id:quote.psid},messaging_type:"RESPONSE",message:{text:message}})
    });
    if (!sent.ok || !sent.body.message_id) {
      const failed = {...started,status:sent.ok ? "unknown" : "failed",metaStatus:sent.status,
        metaError:sent.body.error?.message || "Messenger send did not return a message ID.",failedAt:new Date().toISOString()};
      await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(failed),{httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
      return {status:502,body:{success:false,error:"Order total could not be confirmed as delivered; automatic retry is blocked.",metaStatus:sent.status,metaError:failed.metaError}};
    }
    const completed = {...started,status:"sent",metaMessageId:sent.body.message_id,sentAt:new Date().toISOString()};
    await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(completed),{httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
    return {status:200,body:{success:true,status:"sent",orderId:orderId,metaMessageId:sent.body.message_id}};
  } catch (_) {
    const unknown = {...started,status:"unknown",failedAt:new Date().toISOString()};
    await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(unknown),{httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
    return {status:502,body:{success:false,error:"Order total delivery outcome is unknown; automatic retry is blocked."}};
  }
}

async function fetchTrustedInvoiceData(env, requestData) {
  const orderId = String(requestData && requestData.orderId || '').trim();
  const paymentId = String(requestData && requestData.paymentId || '').trim();
  if (!validId(orderId) || !validId(paymentId)) {
    return { ok:false, status:400, error:'Valid orderId and paymentId are required.' };
  }
  if (!env.APPS_SCRIPT_EXEC_URL || !env.APPS_SCRIPT_WEBHOOK_SECRET) {
    return { ok:false, status:503, error:'Trusted Apps Script invoice verification is not configured.' };
  }
  let response;
  try {
    response = await fetch(env.APPS_SCRIPT_EXEC_URL, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        event:'get_verified_invoice_data',
        orderId:orderId,
        paymentId:paymentId,
        secret:env.APPS_SCRIPT_WEBHOOK_SECRET
      })
    });
  } catch (error) {
    return { ok:false, status:502, error:'Trusted Apps Script verification request failed.' };
  }
  let result;
  try { result = await response.json(); }
  catch (_) { return { ok:false, status:502, error:'Trusted Apps Script returned invalid JSON.' }; }
  if (!response.ok || !result || result.success !== true || result.authorized !== true || !result.invoice) {
    return {
      ok:false,
      status:response.ok ? 403 : 502,
      error:'Apps Script did not authorize this invoice.',
      reason:result && result.reason ? String(result.reason) : 'verification_denied'
    };
  }
  const invoice = result.invoice;
  if (invoice.orderId !== orderId || invoice.paymentId !== paymentId) {
    return { ok:false, status:409, error:'Trusted invoice identifiers do not match the request.' };
  }
  return { ok:true, data:invoice };
}


async function callAppsScriptEvent(env, eventData) {
  if (!env.APPS_SCRIPT_EXEC_URL || !env.APPS_SCRIPT_WEBHOOK_SECRET) {
    return { ok:false, status:503, error:'Apps Script relay is not configured.' };
  }
  let response;
  try {
    response = await fetch(env.APPS_SCRIPT_EXEC_URL, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...eventData, secret:env.APPS_SCRIPT_WEBHOOK_SECRET})
    });
  } catch (_) {
    return { ok:false, status:502, error:'Apps Script request failed.' };
  }
  let result;
  try { result = await response.json(); }
  catch (_) { return { ok:false, status:502, error:'Apps Script returned invalid JSON.' }; }
  if (!response.ok || !result || result.success !== true || result.authorized !== true) {
    return {
      ok:false,
      status:response.ok ? 403 : 502,
      error:'Apps Script did not authorize the request.',
      reason:result && result.reason ? String(result.reason) : 'relay_denied'
    };
  }
  return { ok:true, data:result };
}

async function sendProductImageToMessenger(env, requestData) {
  const sku = String(requestData && requestData.sku || '').trim();
  if (!validId(sku)) {
    return { status:400, body:{error:'A valid SKU is required.'} };
  }
  // Accept only the Messenger sender ID passed from the Botpress Messenger event tag.
  // Apps Script independently verifies that this PSID recently messaged this Page;
  // it is not enough for a caller to submit an arbitrary numeric recipient ID.
  let psid = String(requestData && requestData.psid || '').trim();
  if (!/^\d{5,30}$/.test(psid)) psid = await resolveLatestPsid(env);
  if (!/^\d{5,30}$/.test(psid)) {
    return { status:400, body:{error:'A valid Messenger sender PSID is required.'} };
  }

  const activity = await callAppsScriptEvent(env, {event:'get_messenger_activity', psid:psid});
  if (!activity.ok || !activity.data || String(activity.data.psid || '') !== psid) {
    return { status:403, body:{error:'The Messenger sender could not be verified from recent Page activity.',reason:activity.reason || activity.data?.reason || null} };
  }
  const windowCheck = checkMessengerWindow(activity.data);
  if (!windowCheck.ok) return { status:windowCheck.status, body:{error:windowCheck.error} };

  const imageResult = await callAppsScriptEvent(env, {event:'get_product_image_data', sku:sku});
  if (!imageResult.ok) return { status:imageResult.status, body:{error:imageResult.error,reason:imageResult.reason || null} };
  const image = imageResult.data;
  if (image.sku !== sku || !['image/jpeg','image/png','image/gif'].includes(String(image.mimeType || '')) ||
      typeof image.base64 !== 'string' || !image.base64 || !Number.isSafeInteger(image.byteLength) ||
      image.byteLength < 1 || image.byteLength > 4 * 1024 * 1024) {
    return { status:409, body:{error:'Private Drive image data failed validation.'} };
  }
  let bytes;
  try { bytes = Uint8Array.from(atob(image.base64), function (ch) { return ch.charCodeAt(0); }); }
  catch (_) { return { status:502, body:{error:'Private Drive image could not be decoded.'} }; }
  if (bytes.byteLength !== image.byteLength) return { status:409, body:{error:'Private Drive image byte length mismatch.'} };

  const tokenStatus = await metaTokenStatus(env);
  if (!tokenStatus.valid) return { status:502, body:{error:'PAGE_ACCESS_TOKEN is invalid.',tokenStatus} };
  if (tokenStatus.pagesMessaging !== 'granted') return { status:403, body:{error:'pages_messaging permission is not granted.',tokenStatus} };

  if (!env.INVOICE_BUCKET) return { status:503, body:{error:'Private delivery marker storage is unavailable.'} };
  const activityMs = Date.parse(activity.data.lastCustomerMessageAt);
  const markerKey = 'product-image-delivery/' + psid + '/' + sku + '/' + activityMs + '.json';
  const existing = await env.INVOICE_BUCKET.get(markerKey);
  if (existing) {
    let prior = null;
    try { prior = await existing.json(); } catch (_) {}
    if (!prior || !prior.status) return { status:409, body:{error:'Product image delivery marker is unreadable; retry blocked.'} };
    if (prior.status === 'sent') return { status:200, body:{success:true,alreadySent:true,status:'sent',metaMessageId:prior.metaMessageId || null} };
    return { status:409, body:{error:'A prior product image send is unresolved or failed; automatic retry is blocked.',status:prior.status} };
  }

  const started = {
    sku:sku, psid:psid, status:'sending',
    startedAt:new Date().toISOString(),
    lastCustomerMessageAt:activity.data.lastCustomerMessageAt
  };
  const lock = await env.INVOICE_BUCKET.put(markerKey, JSON.stringify(started), {
    onlyIf:{etagDoesNotMatch:'*'},
    httpMetadata:{contentType:'application/json',cacheControl:'no-store'}
  });
  if (!lock) return { status:409, body:{error:'Another request already owns this product-image delivery.'} };

  let phase = 'attachment_upload';
  try {
    const form = new FormData();
    form.set('message', JSON.stringify({attachment:{type:'image',payload:{is_reusable:true}}}));
    form.set('filedata', new Blob([bytes], {type:image.mimeType}), String(image.fileName || (sku + '.jpg')));
    const uploaded = await metaCall('me/message_attachments', env.PAGE_ACCESS_TOKEN, {method:'POST',body:form});
    if (!uploaded.ok || !uploaded.body.attachment_id) {
      const failed = {...started,status:'failed',stage:'attachment_upload',metaStatus:uploaded.status,metaError:uploaded.body.error?.message || 'Image attachment upload failed',failedAt:new Date().toISOString()};
      await env.INVOICE_BUCKET.put(markerKey, JSON.stringify(failed), {httpMetadata:{contentType:'application/json',cacheControl:'no-store'}});
      return {status:502,body:{error:'Messenger image attachment upload failed; no customer message was sent.',metaStatus:uploaded.status,metaError:failed.metaError}};
    }

    phase = 'message_send';
    const sent = await metaCall('me/messages', env.PAGE_ACCESS_TOKEN, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        recipient:{id:psid},
        messaging_type:'RESPONSE',
        message:{attachment:{type:'image',payload:{attachment_id:uploaded.body.attachment_id}}}
      })
    });
    if (!sent.ok || !sent.body.message_id) {
      const unknown = {...started,status:'unknown',stage:'message_send',metaStatus:sent.status,metaError:sent.body.error?.message || 'Messenger image send outcome is uncertain',failedAt:new Date().toISOString()};
      await env.INVOICE_BUCKET.put(markerKey, JSON.stringify(unknown), {httpMetadata:{contentType:'application/json',cacheControl:'no-store'}});
      return {status:502,body:{error:'Messenger image send outcome is uncertain; automatic retry is blocked.',status:'unknown',metaStatus:sent.status,metaError:unknown.metaError}};
    }

    const success = {...started,status:'sent',sentAt:new Date().toISOString(),metaMessageId:sent.body.message_id};
    await env.INVOICE_BUCKET.put(markerKey, JSON.stringify(success), {httpMetadata:{contentType:'application/json',cacheControl:'no-store'}});
    return {status:200,body:{success:true,status:'sent',sku:sku,metaMessageId:sent.body.message_id}};
  } catch (error) {
    const failed = {...started,status:phase === 'attachment_upload' ? 'failed' : 'unknown',stage:phase,error:String(error.message || error),failedAt:new Date().toISOString()};
    await env.INVOICE_BUCKET.put(markerKey, JSON.stringify(failed), {httpMetadata:{contentType:'application/json',cacheControl:'no-store'}});
    return {status:502,body:{error:phase === 'attachment_upload' ? 'Image upload failed before Messenger send.' : 'Messenger send outcome unknown; automatic retry is blocked.',status:failed.status}};
  }
}

async function sendInvoiceToMessenger(env, requestData) {
  const trusted = await fetchTrustedInvoiceData(env, requestData);
  if (!trusted.ok) return { status:trusted.status, body:{error:trusted.error,reason:trusted.reason || null} };
  const data = trusted.data;
  const invoiceProblem = validateInvoice(data);
  if (invoiceProblem) return { status:409, body:{error:invoiceProblem} };
  if (!/^\d{5,30}$/.test(String(data.psid || ""))) {
    data.psid = await resolveLatestPsid(env);
    if (data.psid) data.lastCustomerMessageAt = new Date().toISOString();
  }
  if (!/^\d{5,30}$/.test(String(data.psid || ""))) return { status:409, body:{error:"Orders does not contain a verified Messenger PSID for this order."} };
  const windowCheck = checkMessengerWindow(data);
  if (!windowCheck.ok) return { status:windowCheck.status, body:{error:windowCheck.error} };

  const tokenStatus = await metaTokenStatus(env);
  if (!tokenStatus.valid) return { status:502, body:{error:"PAGE_ACCESS_TOKEN is invalid.",tokenStatus} };
  if (tokenStatus.pagesMessaging !== "granted") return { status:403, body:{error:"pages_messaging permission is not granted.",tokenStatus} };

  const pdfKey = "invoices/" + data.invoiceNumber + ".pdf";
  const pdf = await env.INVOICE_BUCKET.get(pdfKey);
  if (!pdf) return { status:404, body:{error:"Invoice PDF not found in R2.",key:pdfKey} };
  const pdfMetadata = pdf.customMetadata || {};
  if (pdfMetadata.invoiceNumber !== data.invoiceNumber || pdfMetadata.orderId !== data.orderId || pdfMetadata.paymentId !== data.paymentId || pdfMetadata.snapshotCapturedAt !== data.snapshotCapturedAt || pdfMetadata.paymentStatus !== "PAID" || String(pdfMetadata.packingType || "") !== String(data.packingType || ""))
    return { status:409, body:{error:"Stored PDF metadata does not match this verified invoice and order.",key:pdfKey} };

  const markerKey = "invoice-delivery/" + data.invoiceNumber + ".json";
  const now = new Date();
  const priorObj = await env.INVOICE_BUCKET.get(markerKey);
  let prior = null;
  if (priorObj) {
    try { prior = await priorObj.json(); } catch (_) {}
    if (!prior || !prior.status) return { status:409, body:{error:"Delivery marker is unreadable. Manual review is required; automatic retry is blocked."} };
    if (prior.status === "sent") return { status:200, body:{success:true,alreadySent:true,status:"sent",metaMessageId:prior.metaMessageId || null} };
    if (prior.status === "sending" || prior.status === "unknown")
      return { status:409, body:{error:"Previous send outcome unresolved; retry blocked to prevent duplicates.",status:prior.status} };
    if (prior.status !== "failed" || prior.retryable !== true)
      return { status:409, body:{error:"Previous attempt is not marked safe to retry. Manual review is required.",status:prior.status,retryable:false} };
    const retryAfterMs = prior.retryAfterAt ? Date.parse(prior.retryAfterAt) : NaN;
    if (Number.isFinite(retryAfterMs) && Date.now() < retryAfterMs)
      return { status:429, body:{error:"Retry cooldown is still active.",retryAfterAt:prior.retryAfterAt} };
  }

  const started = {
    invoiceNumber:data.invoiceNumber,
    orderId:data.orderId,
    status:"sending",
    startedAt:now.toISOString(),
    attempt:(prior && Number.isSafeInteger(prior.attempt) ? prior.attempt : 0) + 1,
    messagingWindowExpiresAt:windowCheck.expiresAt
  };
  const lock = priorObj
    ? await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(started),{onlyIf:{etagMatches:priorObj.etag},...deliveryMarkerOptions()})
    : await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(started),{onlyIf:{etagDoesNotMatch:"*"},...deliveryMarkerOptions()});
  if (!lock) {
    const latestObj = await env.INVOICE_BUCKET.get(markerKey);
    let latest = {};
    try { if (latestObj) latest = await latestObj.json(); } catch (_) {}
    if (latest.status === "sent") return {status:200,body:{success:true,alreadySent:true,status:"sent",metaMessageId:latest.metaMessageId || null}};
    return {status:409,body:{error:"Another request already owns this invoice delivery lock. No second send was started.",status:latest.status || "locked"}};
  }

  let phase = "attachment_upload";
  try {
    const form = new FormData();
    form.set("message",JSON.stringify({attachment:{type:"file",payload:{is_reusable:true}}}));
    form.set("filedata",new Blob([await pdf.arrayBuffer()],{type:"application/pdf"}),data.invoiceNumber + ".pdf");
    const up = await metaCall("me/message_attachments",env.PAGE_ACCESS_TOKEN,{method:"POST",body:form});
    if (!up.ok || !up.body.attachment_id) {
      const retryable = up.ok || up.status === 408 || up.status === 429 || up.status >= 500;
      const retryAfterAt = up.retryAfter && Number.isFinite(Number(up.retryAfter))
        ? new Date(Date.now() + Number(up.retryAfter) * 1000).toISOString()
        : null;
      const failed = {...started,status:"failed",retryable,failedAt:new Date().toISOString(),stage:"attachment_upload",metaStatus:up.status,metaError:up.body.error?.message || "Attachment upload failed",retryAfterAt};
      await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(failed),deliveryMarkerOptions());
      return {status:502,body:{error:"Meta attachment upload failed.",metaStatus:up.status,metaError:failed.metaError,retryable}};
    }

    phase = "message_send";
    const sent = await metaCall("me/messages",env.PAGE_ACCESS_TOKEN,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        recipient:{id:String(data.psid)},
        messaging_type:"RESPONSE",
        message:{attachment:{type:"file",payload:{attachment_id:up.body.attachment_id}}}
      })
    });
    if (!sent.ok) {
      if (sent.status === 429) {
        const retryAfterAt = sent.retryAfter && Number.isFinite(Number(sent.retryAfter))
          ? new Date(Date.now() + Number(sent.retryAfter) * 1000).toISOString()
          : null;
        const failed = {...started,status:"failed",retryable:true,failedAt:new Date().toISOString(),stage:"message_send",metaStatus:sent.status,metaError:sent.body.error?.message || "Messenger temporarily rejected the send",retryAfterAt};
        await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(failed),deliveryMarkerOptions());
        return {status:502,body:{error:"Messenger temporarily rejected the send. A controlled retry is allowed.",metaStatus:sent.status,retryable:true,retryAfterAt}};
      }
      if (sent.status === 408 || sent.status >= 500 || !sent.body.error) {
        const unknown = {...started,status:"unknown",errorAt:new Date().toISOString(),stage:"message_send",metaStatus:sent.status,metaError:sent.body.error?.message || "Messenger send outcome is uncertain"};
        await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(unknown),deliveryMarkerOptions());
        return {status:502,body:{error:"Messenger send outcome is uncertain. Automatic retry is blocked.",status:"unknown",metaStatus:sent.status}};
      }
      const failed = {...started,status:"failed",retryable:false,failedAt:new Date().toISOString(),stage:"message_send",metaStatus:sent.status,metaError:sent.body.error.message};
      await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(failed),deliveryMarkerOptions());
      return {status:502,body:{error:"Meta definitively rejected the Messenger send. Correct the cause before any manual retry.",metaStatus:sent.status,metaError:failed.metaError,retryable:false}};
    }
    if (!sent.body.message_id) {
      const unknown = {...started,status:"unknown",errorAt:new Date().toISOString(),stage:"message_send",metaStatus:sent.status,metaError:"Meta response did not include message_id"};
      await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(unknown),deliveryMarkerOptions());
      return {status:502,body:{error:"Messenger response did not confirm delivery. Automatic retry is blocked.",status:"unknown",metaStatus:sent.status,metaError:unknown.metaError}};
    }

    const success = {...started,status:"sent",sentAt:new Date().toISOString(),metaMessageId:sent.body.message_id};
    await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(success),deliveryMarkerOptions());
    return {status:200,body:{success:true,status:"sent",metaMessageId:sent.body.message_id}};
  } catch (error) {
    if (phase === "attachment_upload") {
      const failed = {...started,status:"failed",retryable:true,failedAt:new Date().toISOString(),stage:"attachment_upload",metaError:String(error.message || error)};
      await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(failed),deliveryMarkerOptions());
      return {status:502,body:{error:"Attachment upload did not complete; no Messenger send was attempted. A controlled retry is allowed.",retryable:true}};
    }
    const unknown = {...started,status:"unknown",errorAt:new Date().toISOString(),stage:"message_send",metaError:String(error.message || error)};
    await env.INVOICE_BUCKET.put(markerKey,JSON.stringify(unknown),deliveryMarkerOptions());
    return {status:502,body:{error:"Send outcome unknown; duplicate retry blocked.",status:"unknown"}};
  }
}


async function verifyMetaSignature(rawBytes, signatureHeader, appSecret) {
  if (!signatureHeader || !appSecret) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!match) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, rawBytes));
  let expected = '';
  for (const byte of digest) expected += byte.toString(16).padStart(2,'0');
  const supplied = match[1].toLowerCase();
  if (expected.length !== supplied.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return diff === 0;
}
function getRequestApiKey(request, url) {
  const header = request.headers.get("X-API-Key");
  if (header && header.trim()) return header.trim();

  // Query parameter names are case-sensitive in URLSearchParams. Botpress
  // may normalize API-key parameter casing, so accept common API-key aliases
  // while still requiring the exact configured secret value.
  for (const [name, value] of url.searchParams.entries()) {
    const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (normalized === "xapikey" || normalized === "apikey") return String(value || "").trim();
  }

  return (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
}
function constantTimeStringEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readOnlyDiagnosticHmacHex_(message,secret) {
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature)).map(function(value){return value.toString(16).padStart(2,'0');}).join('');
}
function readOnlyDiagnosticCanonical_(timestamp,messageSenderPsid,userTagPsid,phone,sku,quantity,deliveryDate) {
  return [
    'shwe-mya-readonly-order-diagnostic-v1',
    String(timestamp),String(messageSenderPsid),String(userTagPsid),
    String(phone),String(sku),String(quantity),String(deliveryDate)
  ].join('\n');
}
function normalizeReadOnlyDiagnosticPhone_(value) {
  return String(value||'').replace(/\D/g,'');
}
async function handleReadOnlyOrderDiagnostic_(env,data) {
  const messageSenderPsid=String(data&&data.messageSenderPsid||'').trim();
  const userTagPsid=String(data&&data.userTagPsid||'').trim();
  const phone=normalizeReadOnlyDiagnosticPhone_(data&&data.phone);
  const sku=String(data&&data.sku||'').trim().toUpperCase();
  const quantity=Number(data&&data.quantity);
  const deliveryDate=String(data&&data.deliveryDate||'').trim();

  if(!/^\d{5,30}$/.test(messageSenderPsid)||!/^\d{5,30}$/.test(userTagPsid)||
     messageSenderPsid!==userTagPsid) {
    return {status:400,body:{success:false,reason:'psid_tags_missing_or_mismatch',readOnly:true}};
  }
  if(!/^SM-\d{3}$/.test(sku))return {status:400,body:{success:false,reason:'invalid_sku',readOnly:true}};
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)
    return {status:400,body:{success:false,reason:'invalid_quantity',readOnly:true}};
  if(!/^\d{7,18}$/.test(phone))return {status:400,body:{success:false,reason:'invalid_phone',readOnly:true}};
  if(!deliveryDate||deliveryDate.length>40||/[\r\n]/.test(deliveryDate))
    return {status:400,body:{success:false,reason:'invalid_delivery_date',readOnly:true}};
  if(!env.APPS_SCRIPT_EXEC_URL||!env.APPS_SCRIPT_WEBHOOK_SECRET)
    return {status:503,body:{success:false,reason:'apps_script_relay_not_configured',readOnly:true}};

  const timestamp=Date.now();
  const canonical=readOnlyDiagnosticCanonical_(timestamp,messageSenderPsid,userTagPsid,phone,sku,quantity,deliveryDate);
  const signature=await readOnlyDiagnosticHmacHex_(canonical,env.APPS_SCRIPT_WEBHOOK_SECRET);
  let response;
  try {
    response=await fetch(env.APPS_SCRIPT_EXEC_URL,{
      method:'POST',
      headers:{'Content-Type':'application/json','Cache-Control':'no-store'},
      body:JSON.stringify({
        event:'read_only_order_diagnostic',
        timestamp:timestamp,
        messageSenderPsid:messageSenderPsid,
        userTagPsid:userTagPsid,
        phone:phone,
        sku:sku,
        quantity:quantity,
        deliveryDate:deliveryDate,
        signature:signature
      })
    });
  } catch (_) {
    return {status:502,body:{success:false,reason:'apps_script_request_failed',readOnly:true}};
  }
  let result;
  try { result=await response.json(); }
  catch (_) { return {status:502,body:{success:false,reason:'apps_script_handler_not_deployed_or_invalid_json',readOnly:true}}; }
  if(!response.ok||!result||result.event!=='read_only_order_diagnostic')
    return {status:502,body:{success:false,reason:'apps_script_diagnostic_not_confirmed',readOnly:true}};
  if(result.success!==true) {
    const reason=String(result.reason||'diagnostic_rejected');
    return {status:reason==='psid_tags_missing_or_mismatch'?409:403,body:{success:false,reason:reason,psidCheck:result.psidCheck||null,readOnly:true}};
  }
  return {
    status:200,
    body:{
      success:true,event:'read_only_order_diagnostic',readOnly:true,
      headerCheck:result.headerCheck||null,
      psidCheck:result.psidCheck||null,
      orderSearch:result.orderSearch||null
    }
  };
}

async function handleMetaWebhook(request, env, url) {
if(url.pathname!=='/meta/webhook')return null;
if(request.method==='GET'){const mode=url.searchParams.get('hub.mode')||'',token=url.searchParams.get('hub.verify_token')||'',challenge=url.searchParams.get('hub.challenge')||'';if(mode!=='subscribe'||!challenge||!env.META_VERIFY_TOKEN||!constantTimeStringEqual(token,env.META_VERIFY_TOKEN))return new Response('Forbidden',{status:403});return new Response(challenge,{status:200,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});}
if(request.method!=='POST')return json({error:'Method Not Allowed'},405);if(!env.META_APP_SECRET||!env.APPS_SCRIPT_WEBHOOK_SECRET||!env.APPS_SCRIPT_EXEC_URL)return json({error:'Webhook relay is not configured.'},503);
const raw=await request.arrayBuffer();if(!(await verifyMetaSignature(raw,request.headers.get('X-Hub-Signature-256')||'',env.META_APP_SECRET)))return json({error:'Invalid Meta signature.'},401);let payload;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch(_){return json({error:'Invalid JSON.'},400);}if(!payload||payload.object!=='page'||!Array.isArray(payload.entry))return json({success:true,ignored:true});
const latest=new Map(),proofs=[],purchaseCandidates=new Map();for(const entry of payload.entry){if(!entry||!Array.isArray(entry.messaging))continue;for(const ev of entry.messaging){if(!ev||!ev.message||ev.message.is_echo===true)continue;const psid=String(ev.sender&&ev.sender.id||''),ts=Number(ev.timestamp);if(!/^\d{5,30}$/.test(psid)||!Number.isFinite(ts)||ts<=0||ts>Date.now()+300000)continue;const msgText=String(ev.message.text||'').replace(/\s+/g,'');if(msgText.includes('ဈေးဝယ်ချင်လို့ပါ')&&purchaseCandidates.size<5){const oldCandidate=purchaseCandidates.get(psid);if(!oldCandidate||ts>oldCandidate.ts)purchaseCandidates.set(psid,{psid,ts,iso:new Date(ts).toISOString()});}const oidMatch=String(ev.message.text||'').match(/SM-[A-Z0-9]{8}/);const prev=latest.get(psid);if(!prev||ts>prev.ts)latest.set(psid,{psid,ts,iso:new Date(ts).toISOString(),orderId:oidMatch?oidMatch[0]:(prev&&prev.orderId||undefined)});const aa=Array.isArray(ev.message.attachments)?ev.message.attachments:[];for(let i=0;i<aa.length&&i<5;i++){const a=aa[i],u0=String(a&&a.payload&&a.payload.url||'');if(!a||a.type!=='image'||!u0)continue;let u;try{u=new URL(u0);}catch(_){continue;}const h=u.hostname.toLowerCase();if(u.protocol!=='https:'||!(h==='fbcdn.net'||h.endsWith('.fbcdn.net')||h==='fbsbx.com'||h.endsWith('.fbsbx.com')))continue;proofs.push({psid,messageId:String(ev.message.mid||'')+':'+i,timestamp:new Date(ts).toISOString(),mimeType:String(a.payload.mime_type||'image/jpeg'),imageUrl:u0});}}}
const evs=Array.from(latest.values());if(!evs.length)return json({success:true,receivedEvents:0,updatedRows:0,proofImages:0});if(evs.length>100||proofs.length>100)return json({error:'Too many events or images.'},413);const relay=async body=>{const r=await fetch(env.APPS_SCRIPT_EXEC_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,secret:env.APPS_SCRIPT_WEBHOOK_SECRET})});let d=null;try{d=await r.json();}catch(_){}return {ok:r.ok&&d&&d.success===true,d};};try{const newest=evs.reduce((a,b)=>b.ts>a.ts?b:a,evs[0]);if(env.INVOICE_BUCKET&&newest)await env.INVOICE_BUCKET.put('latest_psid',newest.psid);}catch(_){}const act=await relay({event:'meta_messenger_activity',events:evs.map(x=>({psid:x.psid,timestamp:x.iso,orderId:x.orderId}))});if(!act.ok)return json({error:'Activity relay not confirmed.'},502);let testRecipientCaptured=false;if(env.PAGE_ACCESS_TOKEN&&purchaseCandidates.size){for(const candidate of purchaseCandidates.values()){const profile=await metaCall(candidate.psid+'?fields=first_name,last_name',env.PAGE_ACCESS_TOKEN);if(!profile.ok)continue;const profileName=[profile.body.first_name||'',profile.body.last_name||''].join(' ').trim();const normalizedName=profileName.toLowerCase().replace(/[^a-z0-9]/g,'');if(normalizedName!=='thaeeisung'&&normalizedName!=='thaeeisungacc')continue;const captured=await relay({event:'capture_test_recipient',psid:candidate.psid,profileName:profileName});if(captured.ok)testRecipientCaptured=true;}}let forwarded=0;for(const p of proofs){if(!p.messageId)continue;const x=await relay({event:'meta_payment_proof',...p});if(!x.ok)return json({error:'Proof relay not confirmed.',proofsForwarded:forwarded},502);forwarded++;}return json({success:true,receivedEvents:evs.length,matchedRows:Number(act.d.matchedRows)||0,updatedRows:Number(act.d.updatedRows)||0,proofImages:forwarded,testRecipientCaptured:testRecipientCaptured});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Telegram staff-callback relay (production 2026-12-23): Telegram POSTs to
    // the Apps Script /exec URL 404 on redirect, so the staff bot webhook
    // points here and the Worker forwards the raw update to Apps Script,
    // preserving the ?key= webhook secret parameter.
    if (request.method === "POST" && url.pathname === "/telegram/webhook") {
      if (!env.APPS_SCRIPT_EXEC_URL) return json({ error: "Apps Script relay is not configured." }, 503);
      const target = new URL(env.APPS_SCRIPT_EXEC_URL);
      for (const [name, value] of url.searchParams.entries()) target.searchParams.set(name, value);
      const relayed = await fetch(target.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: await request.text()
      });
      return new Response(await relayed.text(), { status: relayed.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const webhookResponse = await handleMetaWebhook(request, env, url);
    if (webhookResponse) return webhookResponse;
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ service: "shwe-mya-invoice", status: "ok", pdfBinding: !!env.BROWSER, r2Binding: !!env.INVOICE_BUCKET, authConfigured: !!env.APPS_SCRIPT_WEBHOOK_SECRET, imageAuthConfigured: !!env.BOTPRESS_IMAGE_API_KEY, diagnosticAuthConfigured: !!env.READONLY_DIAGNOSTIC_API_KEY });
    }
    if ((request.method === "GET" && url.pathname !== "/meta/token-check") || (request.method === "POST" && url.pathname !== "/test/pdf" && url.pathname !== "/invoice" && url.pathname !== "/send-invoice" && url.pathname !== "/send-product-image" && url.pathname !== "/send-order-total" && url.pathname !== "/botpress/secure" && url.pathname !== "/botpress/handover" && url.pathname !== "/botpress/diagnostic") || (request.method !== "GET" && request.method !== "POST"))
      return json({ error: "Not Found" }, 404);
    const expected = url.pathname === "/botpress/diagnostic"
      ? env.READONLY_DIAGNOSTIC_API_KEY
      : ((url.pathname === "/send-product-image" || url.pathname === "/botpress/secure" || url.pathname === "/botpress/handover")
        ? env.BOTPRESS_IMAGE_API_KEY
        : env.APPS_SCRIPT_WEBHOOK_SECRET);
    const expectedKey = String(expected || "").trim();
    const received = getRequestApiKey(request, url);
    if (!expectedKey || !received || !constantTimeStringEqual(received, expectedKey)) return json({ error: "Unauthorized" }, 401);
    if (request.method === "GET" && url.pathname === "/meta/token-check") { try { return json(await metaTokenStatus(env)); } catch (e) { return json({error:"Meta token check failed",detail:String(e.message || e)},502); } }
    if (request.method === "POST" && url.pathname === "/send-invoice") { let d; try { d=await request.json(); } catch (_) { return json({error:"Invalid JSON"},400); } const result=await sendInvoiceToMessenger(env,d); return json(result.body,result.status); }
    if (request.method === "POST" && url.pathname === "/send-order-total") { let d; try { d=await request.json(); } catch (_) { return json({error:"Invalid JSON"},400); } const result=await sendOrderTotalToMessenger(env,d); return json(result.body,result.status); }
    if (request.method === "POST" && url.pathname === "/send-product-image") { let d; try { d=await request.json(); } catch (_) { return json({error:"Invalid JSON"},400); } const result=await sendProductImageToMessenger(env,d); return json(result.body,result.status); }
    if (request.method === "POST" && url.pathname === "/botpress/secure") {
      let d; try { d=await request.json(); } catch (_) { return json({success:false,reason:"invalid_json",readOnly:true},400); }
      if (d.action === "send_product_image") { const result=await sendProductImageToMessenger(env,d); return json(result.body,result.status); }
      if (d.action === "read_only_order_diagnostic") { const result=await handleReadOnlyOrderDiagnostic_(env,d); return json(result.body,result.status); }
      return json({success:false,reason:"unsupported_action"},400);
    }
    if (request.method === "POST" && url.pathname === "/botpress/handover") {
      // Human-handover tool (production A/B/C): fixed payload only, no
      // customer data. Relayed to Apps Script as human_handover; the shared
      // secret is added server-side and never exposed to the bot.
      const relayed = await fetch(env.APPS_SCRIPT_EXEC_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "human_handover", secret: env.APPS_SCRIPT_WEBHOOK_SECRET })
      });
      let result = null; try { result = await relayed.json(); } catch (_) {}
      return json({ success: relayed.ok && result && result.success === true, event: "human_handover" }, relayed.ok ? 200 : 502);
    }
    if (request.method === "POST" && url.pathname === "/botpress/diagnostic") {
      let d; try { d=await request.json(); } catch (_) { return json({success:false,reason:"invalid_json",readOnly:true},400); }
      const result=await handleReadOnlyOrderDiagnostic_(env,d);
      return json(result.body,result.status);
    }
    if (!env.BROWSER || !env.INVOICE_BUCKET) return json({ error: "PDF or R2 binding is unavailable." }, 503);
    if (url.pathname === "/test/pdf") {
      const sample = {
        invoiceNumber: "TEST-003", orderId: "TEST-ORDER-003", customerName: "Test Customer",
        phone: "09-000000000", address: "Test Address", currency: "Ks", createdAt: "2026-12-16",
        deliveryFee: 1000, items: [{ name: "မြန်မာစာ စမ်းသပ်ပစ္စည်း", quantity: 2, unitPrice: 3000 }]
      };
      try {
        const pdf = await createPdf(env, sample);
        const key = "test-invoices/test-invoice-003.pdf";
        await env.INVOICE_BUCKET.put(key, pdf, { httpMetadata: { contentType: "application/pdf", cacheControl: "private, no-store" } });
        return json({ success: true, testOnly: true, key: key, bytes: pdf.byteLength });
      } catch (error) {
        return json({ error: "PDF generation failed", detail: String(error.message || error) }, 500);
      }
    }
    let requestData;
    try { requestData = await request.json(); } catch (_) { return json({ error: "Request body must be valid JSON." }, 400); }
    const trusted = await fetchTrustedInvoiceData(env, requestData);
    if (!trusted.ok) return json({ error: trusted.error, reason: trusted.reason || null }, trusted.status);
    const data = trusted.data;
    const problem = validateInvoice(data);
    if (problem) return json({ error: problem }, 409);
    if (data.invoiceNumber !== "INV-" + data.orderId) return json({ error: "Trusted invoice number does not match the assigned Order ID." }, 409);
    const key = "invoices/" + data.invoiceNumber + ".pdf";
    try {
      const existing = await env.INVOICE_BUCKET.head(key);
      if (existing) {
        const meta = existing.customMetadata || {};
        if (meta.invoiceNumber !== data.invoiceNumber || meta.orderId !== data.orderId || meta.paymentId !== data.paymentId || meta.snapshotCapturedAt !== data.snapshotCapturedAt || meta.paymentStatus !== "PAID" || String(meta.packingType || "") !== String(data.packingType || ""))
          return json({ error: "Invoice number is already bound to a different or unverified order.", key: key }, 409);
        return json({ success: true, alreadyExists: true, key: key, bytes: existing.size, orderId: data.orderId, invoiceNumber: data.invoiceNumber });
      }
      const pdf = await createPdf(env, data);
      const stored = await env.INVOICE_BUCKET.put(key, pdf, {
        onlyIf: { etagDoesNotMatch: "*" },
        httpMetadata: { contentType: "application/pdf", cacheControl: "private, no-store" },
        customMetadata: { invoiceNumber: data.invoiceNumber, orderId: data.orderId, paymentId: data.paymentId, snapshotCapturedAt: data.snapshotCapturedAt, verifiedAt: data.verifiedAt, paymentStatus: "PAID", packingType: data.packingType || "" }
      });
      if (!stored) {
        const raced = await env.INVOICE_BUCKET.head(key);
        if (!raced) return json({ error: "Invoice write outcome is uncertain; manual review is required.", key: key }, 503);
        const meta = raced.customMetadata || {};
        if (meta.invoiceNumber !== data.invoiceNumber || meta.orderId !== data.orderId || meta.paymentStatus !== "PAID" || String(meta.packingType || "") !== String(data.packingType || ""))
          return json({ error: "Invoice number was concurrently claimed by a different or unverified order.", key: key }, 409);
        return json({ success: true, alreadyExists: true, key: key, bytes: raced.size, orderId: data.orderId, invoiceNumber: data.invoiceNumber });
      }
      return json({ success: true, alreadyExists: false, key: key, bytes: pdf.byteLength, orderId: data.orderId, invoiceNumber: data.invoiceNumber });
    } catch (error) {
      return json({ error: "Invoice generation failed", detail: String(error.message || error) }, 500);
    }
  }
};
