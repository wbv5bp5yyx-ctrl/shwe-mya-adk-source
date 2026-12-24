const JP_PREFECTURES_ = [
  '北海道','青森県','岩手県','宮城県','秋田県','山形県','福島県',
  '茨城県','栃木県','群馬県','埼玉県','千葉県','東京都','神奈川県',
  '新潟県','富山県','石川県','福井県','山梨県','長野県','岐阜県',
  '静岡県','愛知県','三重県','滋賀県','京都府','大阪府','兵庫県',
  '奈良県','和歌山県','鳥取県','島根県','岡山県','広島県','山口県',
  '徳島県','香川県','愛媛県','高知県','福岡県','佐賀県','長崎県',
  '熊本県','大分県','宮崎県','鹿児島県','沖縄県'
];

function isCanonicalJapanesePrefecture_(value) {
  return JP_PREFECTURES_.indexOf(String(value || '').trim()) !== -1;
}

function getUniqueDomesticOriginPrefecture_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('Delivery Rate sheet has no domestic rate rows.');
  const origins = sheet.getRange(2, 8, lastRow - 1, 1).getDisplayValues()
    .map(function (row) { return String(row[0] || '').trim(); })
    .filter(function (value) { return value !== ''; });
  const uniqueOrigins = Array.from(new Set(origins));
  if (uniqueOrigins.length !== 1 || !isCanonicalJapanesePrefecture_(uniqueOrigins[0])) {
    throw new Error('Delivery Rate H column must contain exactly one canonical Shwe & Mya dispatch prefecture. Found: ' + uniqueOrigins.join(', '));
  }
  return uniqueOrigins[0];
}

function isEligibleDomesticFreeDelivery_(currency, lines, subtotal) {
  return currency === '¥' &&
    Array.isArray(lines) && lines.length > 0 &&
    lines.every(function (line) { return !!line && line.sale === false; }) &&
    Number.isSafeInteger(subtotal) && subtotal >= 8000;
}

/**
 * Staff packing review and Japan domestic delivery quote support.
 * This file is designed to be copied into the existing Production Apps Script project.
 * It does not create or alter any Sheets columns.
 */
const JP_PACKING_OPTIONS_ = [
  {code:'60', label:'60 Size', feeIndex:3},
  {code:'80', label:'80 Size', feeIndex:4},
  {code:'100', label:'100 Size', feeIndex:5},
  {code:'120', label:'120 Size', feeIndex:6},
  {code:'140', label:'140 Size', feeIndex:7},
  {code:'160', label:'160 Size', feeIndex:8},
  {code:'170', label:'170 Size', feeIndex:9},
  {code:'LP-LIGHT', label:'Letter Pack Light', buttonText:'Letter Pack Light (≤3cm)', feeIndex:11},
  {code:'LP-PLUS', label:'Letter Pack Plus', buttonText:'Letter Pack Plus (>3cm)', feeIndex:12}
];

function buildPackingKeyboard_(orderIdValue, snapshotValue) {
  const orderId = String(orderIdValue || '').trim();
  let snapshot;
  try { snapshot = JSON.parse(String(snapshotValue || '')); } catch (_) { return null; }
  const requestKey = String(snapshot && snapshot.requestKey || '').trim();
  const reference = orderId || requestKey;
  if ((!orderId && !/^sm-[a-f0-9]{8}$/.test(requestKey)) ||
      (orderId && !/^SM-[A-Za-z0-9_-]{1,80}$/.test(orderId)) ||
      !snapshot || snapshot.version !== 2 ||
      snapshot.deliveryMode !== 'JP_DOMESTIC_SIZE') return null;
  // Version 38: buttons are attached even when packingType is already set,
  // so a re-notification can resend the customer quote.

  const rows = [];
  for (let i = 0; i < JP_PACKING_OPTIONS_.length; i += 2) {
    const row = [];
    JP_PACKING_OPTIONS_.slice(i, i + 2).forEach(function (option) {
      const callbackData = 'pack:' + reference + ':' + option.code;
      if (Utilities.newBlob(callbackData).getBytes().length > 64) {
        throw new Error('Packing callback data exceeds Telegram limit.');
      }
      row.push({text:option.buttonText || option.label, callback_data:callbackData});
    });
    rows.push(row);
  }
  return rows;
}
function packingOptionByCode_(code) {
  return JP_PACKING_OPTIONS_.find(function (option) { return option.code === code; }) || null;
}

function packingOptionByLabel_(label) {
  return JP_PACKING_OPTIONS_.find(function (option) { return option.label === label; }) || null;
}

function findUniqueOrderById_(sheet, orderId, orderCol) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('Orders sheet has no data rows.');
  const matches = sheet.getRange(2, orderCol['Order ID'] + 1, lastRow - 1, 1)
    .createTextFinder(orderId).matchEntireCell(true).findAll();
  if (matches.length !== 1) {
    throw new Error('Order ID must match exactly one Orders row. Found: ' + matches.length);
  }
  return matches[0].getRow();
}

function findUniqueOrderByRequestKey_(sheet, requestKey, orderCol) {
  const snapshotColumn = orderCol['Order Line Snapshot JSON'];
  if (snapshotColumn === undefined) throw new Error('Orders snapshot column is missing.');
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('Orders sheet has no data rows.');
  const snapshots = sheet.getRange(2, snapshotColumn + 1, lastRow - 1, 1).getDisplayValues();
  const matches = [];
  snapshots.forEach(function (row, index) {
    let snapshot;
    try { snapshot = JSON.parse(String(row[0] || '')); } catch (_) { return; }
    if (String(snapshot && snapshot.requestKey || '').trim() === requestKey) {
      matches.push(index + 2);
    }
  });
  if (matches.length !== 1) {
    throw new Error('Order request key must match exactly one Orders row. Found: ' + matches.length);
  }
  return matches[0];
}

function getDomesticPackingFee_(sheet, origin, destinationPrefecture, destinationCity, option, expectedCurrency) {
  const expectedHeaders = [
    '発送元','都道府県','地域','60サイズ(税込)','80サイズ(税込)',
    '100サイズ(税込)','120サイズ(税込)','140サイズ(税込)',
    '160サイズ(税込)','170サイズ(税込)','Currency',
    'レターパックライト（3cm以下・4kg以下）',
    'レターパックプラス（3cm超・4kg以下）'
  ];
  const actualHeaders = sheet.getRange(1, 8, 1, 13).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  if (actualHeaders.some(function (value, index) { return value !== expectedHeaders[index]; })) {
    throw new Error('Delivery Rate H:T headers do not match the approved domestic-rate schema.');
  }
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('Delivery Rate sheet has no domestic rate rows.');
  const rows = sheet.getRange(2, 8, lastRow - 1, 13).getDisplayValues(); // H:T
  const matches = rows.filter(function (row) {
    // Version 33: lookup key is H + I only. J is region (地域), NOT city/ward,
    // and must never be a match key. destinationCity is kept for display.
    return String(row[0] || '').trim() === origin &&
      String(row[1] || '').trim() === destinationPrefecture;
  });
  if (matches.length !== 1) {
    const routeLabel = origin + ' → ' + destinationPrefecture;
    throw new Error(matches.length === 0
      ? 'No exact domestic rate row for ' + routeLabel + '.'
      : 'Duplicate domestic rate rows for ' + routeLabel + '.');
  }
  const row = matches[0];
  const currency = String(row[10] || '').trim(); // R
  const rawFee = String(row[option.feeIndex] || '').replace(/,/g, '').trim();
  if (currency !== expectedCurrency) throw new Error('Domestic delivery currency does not match the product currency.');
  if (!/^\d+$/.test(rawFee)) throw new Error('Selected packing-size fee is blank or invalid in the domestic rate row.');
  const fee = Number(rawFee);
  if (!Number.isSafeInteger(fee) || fee <= 0) throw new Error('Selected packing-size fee must be a positive whole amount.');
  return {fee:fee, currency:currency};
}

function handlePackingSelectionLocked_(callback, orderReference, option) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const orders = ss && ss.getSheetByName('Orders');
  const rates = ss && ss.getSheetByName('Delivery Rate');
  if (!orders || !rates) throw new Error('Orders or Delivery Rate sheet is missing.');

  const orderHeaders = orders.getRange(1, 1, 1, orders.getLastColumn())
    .getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  const col = {};
  orderHeaders.forEach(function (name, index) { col[name] = index; });
  ['Order ID','Subtotal','Delivery Fee','Total','Order Status','Order Line Snapshot JSON']
    .forEach(function (name) { if (col[name] === undefined) throw new Error('Orders missing header: ' + name); });

  const isRequestKey = /^sm-[a-f0-9]{8}$/.test(orderReference);
  const rowNumber = isRequestKey
    ? findUniqueOrderByRequestKey_(orders, orderReference, col)
    : findUniqueOrderById_(orders, orderReference, col);
  const rowRange = orders.getRange(rowNumber, 1, 1, orders.getLastColumn());
  const row = rowRange.getDisplayValues()[0];
  const orderId = String(row[col['Order ID']] || '').trim();
  if (!orderId) throw new Error('Order ID is missing; this order needs manual review before packing.');
  if (!isRequestKey && orderId !== orderReference) throw new Error('Order ID changed during packing selection.');
  if (isRequestKey && findUniqueOrderById_(orders, orderId, col) !== rowNumber) {
    throw new Error('The Order ID does not uniquely identify this order row.');
  }
  if (String(row[col['Order Status']] || '').trim().toUpperCase() !== 'PENDING') {
    throw new Error('Only a Pending order can receive a packing selection.');
  }

  let snapshot;
  try { snapshot = JSON.parse(String(row[col['Order Line Snapshot JSON']] || '')); }
  catch (_) { throw new Error('Order snapshot is not valid JSON.'); }
  if (!snapshot || snapshot.version !== 2 || snapshot.deliveryMode !== 'JP_DOMESTIC_SIZE' ||
      !Array.isArray(snapshot.lines) || !snapshot.lines.length) {
    throw new Error('Order does not contain the required Japan domestic order snapshot.');
  }
  if (snapshot.packingType) {
    if (snapshot.packingType === option.label) {
      telegramApi_('sendMessage', {
        chat_id: callback.message.chat.id,
        text: 'ℹ️ ' + orderId + ' မှာ ' + option.label + ' ကို ရွေးပြီးသားဖြစ်ပါတယ်။ ထပ်မံပြောင်းလဲခြင်းမပြုပါ။'
      });
      return {success:true, alreadySelected:true};
    }
    throw new Error('A different packing type is already saved for this Order ID. Manual review is required.');
  }

  const snapshotOrigin = String(snapshot.deliveryRoute && snapshot.deliveryRoute.origin || '').trim();
  // H (発送元) dispatch origin; I (都道府県) destination prefecture; J (地域) region, not a lookup key.
  const origin = isCanonicalJapanesePrefecture_(snapshotOrigin)
    ? snapshotOrigin
    : getUniqueDomesticOriginPrefecture_(rates);
  const destinationPrefecture = String(snapshot.destinationPrefecture || snapshot.deliveryRoute && snapshot.deliveryRoute.destination || '').trim();
  const destinationCity = String(snapshot.destinationCity || snapshot.deliveryRoute && snapshot.deliveryRoute.destinationCity || '').trim();
  if (!isCanonicalJapanesePrefecture_(origin) || !isCanonicalJapanesePrefecture_(destinationPrefecture)) {
    throw new Error('Delivery Rate H must contain one canonical dispatch prefecture and the order must include a destination prefecture.');
  }

  let subtotal = 0;
  let totalWeightKg = 0;
  snapshot.lines.forEach(function (line) {
    if (!line || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
        !Number.isSafeInteger(line.unitPrice) || line.unitPrice <= 0 ||
        !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0 ||
        line.currency !== snapshot.currency || typeof line.sale !== 'boolean') {
      throw new Error('Order snapshot line data is incomplete or invalid.');
    }
    subtotal += line.quantity * line.unitPrice;
    totalWeightKg += line.quantity * line.unitWeightKg;
  });
  if (subtotal !== snapshot.goodsSubtotal ||
      paymentProofTrustedMoney_(row[col['Subtotal']]) !== subtotal) {
    throw new Error('Order subtotal does not match the immutable product snapshot.');
  }
  if (Math.ceil(totalWeightKg) !== snapshot.billableWeightKg ||
      Math.abs(totalWeightKg - snapshot.totalWeightKg) > 0.000001) {
    throw new Error('Order weight does not match the immutable product snapshot.');
  }
  if ((option.code === 'LP-LIGHT' || option.code === 'LP-PLUS') && totalWeightKg > 4) {
    throw new Error('Letter Pack is limited to 4 kg. Select a parcel size instead.');
  }

  const feeResult = getDomesticPackingFee_(rates, origin, destinationPrefecture, destinationCity, option, snapshot.currency);
  const freeDelivery = isEligibleDomesticFreeDelivery_(snapshot.currency, snapshot.lines, subtotal);
  const chargedDeliveryFee = freeDelivery ? 0 : feeResult.fee;
  const total = subtotal + chargedDeliveryFee;
  if (!Number.isSafeInteger(total)) throw new Error('Order total exceeds the supported amount range.');

  snapshot.destinationCity = destinationCity;
  snapshot.deliveryRoute = {
    origin:origin,
    destination:destinationPrefecture,
    destinationCity:destinationCity,
    routeCode:'JP-DOMESTIC-SIZE'
  };
  snapshot.packingType = option.label;
  snapshot.baseDeliveryFee = feeResult.fee;
  snapshot.freeDelivery = freeDelivery;
  snapshot.deliveryFee = chargedDeliveryFee;
  snapshot.total = total;
  snapshot.packingSelectedAt = new Date().toISOString();

  // Only H, I and T are updated. Other order/customer fields remain untouched.
  orders.getRange(rowNumber, col['Delivery Fee'] + 1, 1, 2)
    .setValues([[chargedDeliveryFee, total]]);
  orders.getRange(rowNumber, col['Order Line Snapshot JSON'] + 1)
    .setValue(JSON.stringify(snapshot));
  SpreadsheetApp.flush();

  const sendResult = sendOrderQuoteToMessenger_(orderId);
  const statusText = sendResult && sendResult.success
    ? 'Customer delivery quote sent.'
    : 'Packing saved, but customer quote was not confirmed. Staff must follow up manually.' +
      '\nQuote error: ' + String((sendResult && (sendResult.reason ||
        (sendResult.result && (sendResult.result.error || sendResult.result.reason)))) || 'unknown');
  telegramApi_('sendMessage', {
    chat_id: callback.message.chat.id,
    text:'📦 PACKING SAVED\nOrder ID: ' + orderId +
      '\nPacking: ' + option.label +
      '\nDelivery Fee: ' + chargedDeliveryFee + ' ' + feeResult.currency +
      (freeDelivery ? ' (Free delivery eligibility confirmed)' : '') +
      '\nTotal: ' + total + ' ' + feeResult.currency +
      '\n' + statusText
  });
  return {success:true, orderId:orderId, packingType:option.label, deliveryFee:chargedDeliveryFee, total:total, quoteSent:!!(sendResult && sendResult.success)};
}

function sendOrderQuoteToMessenger_(orderId) {
  const props = PropertiesService.getScriptProperties();
  // Version 40: always call the Worker; fall back to the approved URL when
  // the property is blank/mismatched instead of silently skipping the quote.
  const approvedUrl = 'https://shwe-mya-invoice.tz94s44kjv.workers.dev';
  const configuredUrl = String(props.getProperty('INVOICE_WORKER_URL') || '').trim().replace(/\/+$/, '');
  const baseUrl = configuredUrl === approvedUrl ? configuredUrl : approvedUrl;
  const apiSecret = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '').trim();
  if (!apiSecret) {
    return {success:false, reason:'worker_configuration_missing'};
  }
  try {
    const response = UrlFetchApp.fetch(baseUrl + '/send-order-total', {
      method:'post',
      contentType:'application/json',
      headers:{'X-API-Key':apiSecret},
      payload:JSON.stringify({orderId:orderId}),
      muteHttpExceptions:true
    });
    const status = response.getResponseCode();
    let result = {};
    try { result = JSON.parse(response.getContentText()); } catch (_) {}
    return {success:status >= 200 && status < 300 && result.success === true &&
      (result.status === 'sent' || result.status === 'already_sent'), status:status, result:result};
  } catch (error) {
    return {success:false, reason:'worker_request_failed: ' + String(error.message || error).substring(0, 300)};
  }
}

function getVerifiedOrderQuoteForMessenger_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expected = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  if (!expected || String(payload && payload.secret || '') !== expected) {
    return {success:false, authorized:false, reason:'unauthorized'};
  }
  const orderId = String(payload && payload.orderId || '').trim();
  if (!/^SM-[A-Za-z0-9_-]{1,80}$/.test(orderId)) {
    return {success:false, authorized:false, reason:'invalid_order_id'};
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const orders = ss && ss.getSheetByName('Orders');
  if (!orders || orders.getLastRow() < 2) return {success:false, authorized:false, reason:'orders_unavailable'};
  const headers = orders.getRange(1,1,1,orders.getLastColumn()).getDisplayValues()[0]
    .map(function(v){return String(v||'').trim();});
  const col = {};
  headers.forEach(function(name,index){col[name]=index;});
  ['Order ID','Customer Name','Subtotal','Delivery Fee','Total','Order Status','Order Line Snapshot JSON','Messenger PSID','Last Customer At']
    .forEach(function(name){if(col[name]===undefined) throw new Error('Orders missing header: '+name);});
  const rowNumber = findUniqueOrderById_(orders,orderId,col);
  const values = orders.getRange(rowNumber,1,1,orders.getLastColumn()).getValues()[0];
  const display = orders.getRange(rowNumber,1,1,orders.getLastColumn()).getDisplayValues()[0];
  if (String(display[col['Order Status']]||'').trim().toUpperCase() !== 'PENDING') {
    return {success:false,authorized:false,reason:'order_not_pending'};
  }
  let snapshot;
  try {snapshot=JSON.parse(String(values[col['Order Line Snapshot JSON']]||''));}
  catch(_){return {success:false,authorized:false,reason:'snapshot_invalid'};}
  if (!snapshot || snapshot.version!==2 || snapshot.deliveryMode!=='JP_DOMESTIC_SIZE' ||
      !snapshot.packingType || !Array.isArray(snapshot.lines) || !snapshot.lines.length ||
      !Number.isSafeInteger(snapshot.goodsSubtotal) ||
      !Number.isSafeInteger(snapshot.deliveryFee) || snapshot.deliveryFee<0 ||
      !Number.isSafeInteger(snapshot.baseDeliveryFee) || snapshot.baseDeliveryFee<=0 ||
      typeof snapshot.freeDelivery!=='boolean' || !Number.isSafeInteger(snapshot.total) ||
      snapshot.total!==snapshot.goodsSubtotal+snapshot.deliveryFee) {
    return {success:false,authorized:false,reason:'packing_quote_not_ready'};
  }
  let verifiedSubtotal=0;
  let verifiedWeight=0;
  for (let index=0; index<snapshot.lines.length; index++) {
    const line=snapshot.lines[index];
    if (!line || !String(line.sku||'').trim() || !String(line.productName||'').trim() ||
        !Number.isSafeInteger(line.quantity) || line.quantity<=0 ||
        !Number.isSafeInteger(line.unitPrice) || line.unitPrice<=0 ||
        !Number.isFinite(line.unitWeightKg) || line.unitWeightKg<=0 ||
        line.currency!==snapshot.currency || typeof line.sale!=='boolean') {
      return {success:false,authorized:false,reason:'snapshot_line_invalid'};
    }
    verifiedSubtotal += line.quantity * line.unitPrice;
    verifiedWeight += line.quantity * line.unitWeightKg;
  }
  if (verifiedSubtotal!==snapshot.goodsSubtotal ||
      Math.abs(verifiedWeight-snapshot.totalWeightKg)>0.000001 ||
      Math.ceil(verifiedWeight)!==snapshot.billableWeightKg ||
      ((snapshot.packingType==='Letter Pack Light' || snapshot.packingType==='Letter Pack Plus') && verifiedWeight>4)) {
    return {success:false,authorized:false,reason:'snapshot_totals_or_letter_pack_weight_invalid'};
  }
  const option=packingOptionByLabel_(snapshot.packingType);
  const origin=String(snapshot.deliveryRoute && snapshot.deliveryRoute.origin || '').trim();
  const destinationPrefecture=String(snapshot.destinationPrefecture || snapshot.deliveryRoute && snapshot.deliveryRoute.destination || '').trim();
  const destinationCity=String(snapshot.destinationCity || snapshot.deliveryRoute && snapshot.deliveryRoute.destinationCity || '').trim();
  if (!option || !isCanonicalJapanesePrefecture_(origin) ||
      !isCanonicalJapanesePrefecture_(destinationPrefecture)) {
    return {success:false,authorized:false,reason:'packing_route_missing_or_noncanonical'};
  }
  const rates=ss.getSheetByName('Delivery Rate');
  if (!rates) return {success:false,authorized:false,reason:'delivery_rate_sheet_missing'};
  let verifiedFee;
  try { verifiedFee=getDomesticPackingFee_(rates,origin,destinationPrefecture,destinationCity,option,snapshot.currency).fee; }
  catch (_) { return {success:false,authorized:false,reason:'delivery_rate_verification_failed'}; }
  const eligibleFreeDelivery = isEligibleDomesticFreeDelivery_(snapshot.currency, snapshot.lines, snapshot.goodsSubtotal);
  const expectedChargedFee = eligibleFreeDelivery ? 0 : verifiedFee;
  if (verifiedFee!==snapshot.baseDeliveryFee ||
      snapshot.freeDelivery!==eligibleFreeDelivery ||
      snapshot.deliveryFee!==expectedChargedFee ||
      paymentProofTrustedMoney_(display[col['Subtotal']])!==snapshot.goodsSubtotal ||
      paymentProofTrustedMoney_(display[col['Delivery Fee']])!==snapshot.deliveryFee ||
      paymentProofTrustedMoney_(display[col['Total']])!==snapshot.total) {
    return {success:false,authorized:false,reason:'order_amount_or_rate_mismatch'};
  }
  // Version 39: return the quote even when PSID / Last Customer At are blank;
  // the Worker latest-PSID fallback fills them (see risk note in Worker).
  const psid=String(display[col['Messenger PSID']]||'').trim();
  const rawDate=values[col['Last Customer At']];
  const date=rawDate instanceof Date?rawDate:new Date(String(rawDate||''));
  return {success:true,authorized:true,quote:{
    orderId:orderId,psid:/^\d{5,30}$/.test(psid)?psid:'',
    lastCustomerMessageAt:Number.isFinite(date.getTime())?date.toISOString():'',
    customerName:String(display[col['Customer Name']]||'').trim(),
    currency:snapshot.currency,packingType:snapshot.packingType,
    goodsSubtotal:snapshot.goodsSubtotal,deliveryFee:snapshot.deliveryFee,total:snapshot.total
  }};
}


/**
 * Read-only preflight. This function does not write to Sheets, Telegram, Messenger,
 * Cloudflare or Script Properties.
 */
function diagnosePackingSetup_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Production spreadsheet is unavailable.');
  const orders = ss.getSheetByName('Orders');
  const rates = ss.getSheetByName('Delivery Rate');
  const props = PropertiesService.getScriptProperties();
  const expectedOrders = [
    'Order ID','Customer ID','Customer Name','Telegram/User ID','Products',
    'Quantity','Subtotal','Delivery Fee','Total','Address','Order Status',
    'Created At','Notification Sent','Notified At','Phone Number',
    'Preferred Delivery Date','Preferred Delivery Time','Messenger PSID',
    'Last Customer At','Order Line Snapshot JSON'
  ];
  const actualOrders = orders
    ? orders.getRange(1,1,1,20).getDisplayValues()[0].map(function(v){return String(v||'').trim();})
    : [];
  const expectedRates = [
    '発送元','都道府県','地域','60サイズ(税込)','80サイズ(税込)',
    '100サイズ(税込)','120サイズ(税込)','140サイズ(税込)',
    '160サイズ(税込)','170サイズ(税込)','Currency',
    'レターパックライト（3cm以下・4kg以下）',
    'レターパックプラス（3cm超・4kg以下）'
  ];
  const actualRates = rates
    ? rates.getRange(1,8,1,13).getDisplayValues()[0].map(function(v){return String(v||'').trim();})
    : [];
  let sheetOrigin = null;
  let sheetOriginError = null;
  if (rates) {
    try { sheetOrigin = getUniqueDomesticOriginPrefecture_(rates); }
    catch (error) { sheetOriginError = String(error.message || error); }
  }
  const workerUrl = String(props.getProperty('INVOICE_WORKER_URL') || '').trim();
  const secretConfigured = !!String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '').trim();
  return {
    readOnly:true,
    ordersSheetExists:!!orders,
    ordersAtoTHeadersMatch:expectedOrders.every(function(v,i){return actualOrders[i]===v;}),
    domesticRateSheetExists:!!rates,
    domesticRateHeadersHTMatch:expectedRates.every(function(v,i){return actualRates[i]===v;}),
    deliveryRateHOriginUnique:isCanonicalJapanesePrefecture_(sheetOrigin),
    deliveryRateHOrigin:sheetOrigin,
    deliveryRateHOriginError:sheetOriginError,
    invoiceWorkerUrlApproved:workerUrl==='https://shwe-mya-invoice.tz94s44kjv.workers.dev',
    appsScriptWorkerSecretConfigured:secretConfigured,
    noSheetsWrites:true,
    noMessagesSent:true
  };
}

