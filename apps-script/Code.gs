
/**
 * Strictly read-only order diagnostic.
 * This handler is dispatched before LAST_WEBHOOK_HIT is written.
 * It reads only Script Properties, Meta activity cache, and Orders values.
 */
function maybeHandleReadOnlyOrderDiagnostic_(e) {
  const raw = e && e.postData && e.postData.contents;
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch (_) { return null; }
  if (!data || data.event !== 'read_only_order_diagnostic') return null;

  function respond(payload) {
    return ContentService.createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    const secret = String(PropertiesService.getScriptProperties()
      .getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
    if (!secret) return respond({success:false,event:'read_only_order_diagnostic',reason:'diagnostic_secret_not_configured'});

    const timestamp = Number(data.timestamp);
    if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 120000) {
      return respond({success:false,event:'read_only_order_diagnostic',reason:'stale_or_invalid_timestamp'});
    }

    const messageSenderPsid = String(data.messageSenderPsid || '').trim();
    const userTagPsid = String(data.userTagPsid || '').trim();
    const phone = normalizeDiagnosticPhone_(data.phone || '');
    const sku = String(data.sku || '').trim().toUpperCase();
    const quantity = Number(data.quantity);
    const deliveryDate = String(data.deliveryDate || '').trim();

    const validMessagePsid = /^\d{5,30}$/.test(messageSenderPsid);
    const validUserPsid = /^\d{5,30}$/.test(userTagPsid);
    if (!validMessagePsid || !validUserPsid || messageSenderPsid !== userTagPsid) {
      return respond({
        success:false,
        event:'read_only_order_diagnostic',
        reason:'psid_tags_missing_or_mismatch',
        psidCheck:{messageTagValid:validMessagePsid,userTagValid:validUserPsid,tagsMatch:false}
      });
    }
    if (!/^SM-\d{3}$/.test(sku)) return respond({success:false,event:'read_only_order_diagnostic',reason:'invalid_sku'});
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) {
      return respond({success:false,event:'read_only_order_diagnostic',reason:'invalid_quantity'});
    }
    if (!/^\d{7,18}$/.test(phone)) return respond({success:false,event:'read_only_order_diagnostic',reason:'invalid_phone'});
    if (!deliveryDate || deliveryDate.length > 40 || /[\r\n]/.test(deliveryDate)) {
      return respond({success:false,event:'read_only_order_diagnostic',reason:'invalid_delivery_date'});
    }

    const canonical = readOnlyDiagnosticCanonical_(
      timestamp, messageSenderPsid, userTagPsid, phone, sku, quantity, deliveryDate
    );
    const expectedSignature = readOnlyDiagnosticHmacHex_(canonical, secret);
    const suppliedSignature = String(data.signature || '').trim().toLowerCase();
    if (!constantTimeDiagnosticEqual_(expectedSignature, suppliedSignature)) {
      return respond({success:false,event:'read_only_order_diagnostic',reason:'signature_invalid'});
    }

    // Confirm the PSID was recently seen in a Meta-signed inbound Page event.
    // getMessengerActivity_ performs cache reads only.
    const activity = getMessengerActivity_({psid:messageSenderPsid,secret:secret});
    if (!activity || activity.success !== true || activity.authorized !== true ||
        String(activity.psid || '') !== messageSenderPsid) {
      return respond({
        success:false,
        event:'read_only_order_diagnostic',
        reason:'messenger_activity_not_verified',
        psidCheck:{messageTagValid:true,userTagValid:true,tagsMatch:true,metaActivityVerified:false}
      });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return respond({success:false,event:'read_only_order_diagnostic',reason:'production_spreadsheet_unavailable'});
    const sheet = ss.getSheetByName('Orders');
    if (!sheet) {
      return respond({
        success:true,event:'read_only_order_diagnostic',
        headerCheck:{matches:false,checkedRange:'Orders!A1:T1',reason:'orders_sheet_missing'},
        psidCheck:{messageTagValid:true,userTagValid:true,tagsMatch:true,metaActivityVerified:true},
        orderSearch:{performed:false,reason:'orders_sheet_missing'},readOnly:true
      });
    }

    const expectedHeaders = [
      'Order ID','Customer ID','Customer Name','Telegram/User ID','Products',
      'Quantity','Subtotal','Delivery Fee','Total','Address','Order Status',
      'Created At','Notification Sent','Notified At','Phone Number',
      'Preferred Delivery Date','Preferred Delivery Time','Messenger PSID',
      'Last Customer At','Order Line Snapshot JSON'
    ];
    // Read exactly A1:T1. A mismatch stops the diagnostic before row reads.
    const actualHeaders = sheet.getRange(1,1,1,20).getDisplayValues()[0]
      .map(function(value){return String(value || '').trim();});
    const mismatches = [];
    expectedHeaders.forEach(function(expected,index){
      if (actualHeaders[index] !== expected) {
        mismatches.push({column:String.fromCharCode(65+index),expected:expected,actual:actualHeaders[index]});
      }
    });
    const seen = {};
    actualHeaders.forEach(function(header,index){
      if (!header) return;
      if (!seen[header]) seen[header] = [];
      seen[header].push(index+1);
    });
    Object.keys(seen).forEach(function(header){
      if (seen[header].length > 1) {
        mismatches.push({duplicate:header,columns:seen[header].map(function(n){return String.fromCharCode(64+n);})});
      }
    });
    if (mismatches.length) {
      return respond({
        success:true,event:'read_only_order_diagnostic',
        headerCheck:{matches:false,checkedRange:'Orders!A1:T1',mismatches:mismatches},
        psidCheck:{messageTagValid:true,userTagValid:true,tagsMatch:true,metaActivityVerified:true},
        orderSearch:{performed:false,reason:'header_schema_mismatch'},readOnly:true
      });
    }

    const lastRow = sheet.getLastRow();
    const matches = [];
    const manualReviewRows = [];
    let rowsWithThisPsid = 0;
    if (lastRow >= 2) {
      const rows = sheet.getRange(2,1,lastRow-1,20).getDisplayValues();
      rows.forEach(function(row,index){
        const rowPsid = String(row[17] || '').trim();
        if (rowPsid !== messageSenderPsid) return;
        rowsWithThisPsid++;
        if (normalizeDiagnosticPhone_(row[14] || '') !== phone) return;
        if (normalizeDiagnosticDate_(row[15] || '') !== normalizeDiagnosticDate_(deliveryDate)) return;

        const snapshotText = String(row[19] || '').trim();
        if (!snapshotText) { manualReviewRows.push(index+2); return; }
        let snapshot;
        try { snapshot = JSON.parse(snapshotText); }
        catch (_) { manualReviewRows.push(index+2); return; }
        const supportedSnapshot = snapshot && Array.isArray(snapshot.lines) && (
          (snapshot.version === 1 && (!snapshot.deliveryMode || snapshot.deliveryMode === 'JP_MYANMAR_PER_KG')) ||
          (snapshot.version === 2 && snapshot.deliveryMode === 'JP_DOMESTIC_SIZE')
        );
        if (!supportedSnapshot) {
          manualReviewRows.push(index+2); return;
        }
        const lineMatch = snapshot.lines.some(function(line){
          return line &&
            String(line.sku || '').trim().toUpperCase() === sku &&
            Number(line.quantity) === quantity;
        });
        if (!lineMatch) return;
        matches.push({
          rowNumber:index+2,
          orderId:String(row[0] || '').trim(),
          products:String(row[4] || '').trim(),
          quantity:String(row[5] || '').trim(),
          total:String(row[8] || '').trim(),
          status:String(row[10] || '').trim(),
          createdAt:String(row[11] || '').trim(),
          preferredDeliveryDate:String(row[15] || '').trim(),
          preferredDeliveryTime:String(row[16] || '').trim()
        });
      });
    }

    return respond({
      success:true,
      event:'read_only_order_diagnostic',
      headerCheck:{matches:true,checkedRange:'Orders!A1:T1',checkedColumnCount:20},
      psidCheck:{
        messageTagValid:true,userTagValid:true,tagsMatch:true,
        metaActivityVerified:true,valueReturned:false
      },
      orderSearch:{
        performed:true,
        rowsWithThisPsid:rowsWithThisPsid,
        matchCount:matches.length,
        matches:matches,
        manualReviewRowNumbers:manualReviewRows
      },
      readOnly:true
    });
  } catch (_) {
    return respond({success:false,event:'read_only_order_diagnostic',reason:'diagnostic_read_failed'});
  }
}

function readOnlyDiagnosticCanonical_(timestamp,messageSenderPsid,userTagPsid,phone,sku,quantity,deliveryDate) {
  return [
    'shwe-mya-readonly-order-diagnostic-v1',
    String(timestamp),String(messageSenderPsid),String(userTagPsid),
    String(phone),String(sku),String(quantity),String(deliveryDate)
  ].join('\n');
}

function readOnlyDiagnosticHmacHex_(message,secret) {
  const bytes = Utilities.computeHmacSha256Signature(message,secret,Utilities.Charset.UTF_8);
  return bytes.map(function(value){
    const unsigned=(value+256)%256;
    return ('0'+unsigned.toString(16)).slice(-2);
  }).join('');
}

function constantTimeDiagnosticEqual_(a,b) {
  a=String(a||''); b=String(b||'');
  if(a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}

function normalizeDiagnosticPhone_(value) {
  return String(value||'').replace(/\D/g,'');
}

function normalizeDiagnosticDate_(value) {
  const text=String(value||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text;
  const match=text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if(!match)return text.toLowerCase();
  const day=Number(match[1]),month=Number(match[2]),year=Number(match[3]);
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return text.toLowerCase();
  return [String(year).padStart(4,'0'),String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');
}

function checkSheetStructure() {
const ss = SpreadsheetApp.getActiveSpreadsheet();
const requiredSheets = ['Orders', 'Payments'];

requiredSheets.forEach(name => {
const sheet = ss.getSheetByName(name);

if (!sheet) {
  Logger.log('MISSING SHEET: ' + name);
  return;
}

const headers = sheet
  .getRange(1, 1, 1, sheet.getLastColumn())
  .getDisplayValues()[0];

Logger.log(name + ' headers: ' + JSON.stringify(headers));
});
}

function checkTelegramWebhook() {
  const token = PropertiesService.getScriptProperties().getProperty('STAFF_BOT_TOKEN');
  if (!token) throw new Error('STAFF_BOT_TOKEN is missing.');

  const response = UrlFetchApp.fetch(
    'https://api.telegram.org/bot' + token + '/getWebhookInfo',
    { muteHttpExceptions: true }
  );

  const data = JSON.parse(response.getContentText());
  if (!data.ok) {
    throw new Error('Telegram API error: ' + (data.description || 'Unknown error'));
  }

  Logger.log('Webhook configured: ' + Boolean(data.result.url));
  Logger.log('Pending updates: ' + data.result.pending_update_count);
}

function findStaffGroupChatId() {
const token = PropertiesService.getScriptProperties()
.getProperty('STAFF_BOT_TOKEN');

if (!token) {
throw new Error('STAFF_BOT_TOKEN is missing.');
}

const response = UrlFetchApp.fetch(
'https://api.telegram.org/bot' + token + '/getUpdates',
{ method: 'get', muteHttpExceptions: true }
);

const data = JSON.parse(response.getContentText());

if (!data.ok) {
throw new Error(
'Telegram error: ' + (data.description || 'Unknown error')
);
}

const groups = {};

data.result.forEach(update => {
const msg = update.message || update.channel_post;
if (!msg || !msg.chat) return;

const chat = msg.chat;

if (chat.type === 'group' || chat.type === 'supergroup') {
  groups[String(chat.id)] = {
    id: String(chat.id),
    type: chat.type,
    title: chat.title || ''
  };
}
});

const found = Object.values(groups);

if (found.length === 0) {
Logger.log('No staff group found. Check bot membership and group command.');
return;
}

found.forEach(group => {
Logger.log('STAFF GROUP: ' + JSON.stringify(group));
});
}

function sendStaffTelegram_(message, inlineKeyboard) {
const props = PropertiesService.getScriptProperties();
const token = props.getProperty('STAFF_BOT_TOKEN');
const chatId = props.getProperty('CHAT_ID');

if (!token || !chatId) {
throw new Error('STAFF_BOT_TOKEN or CHAT_ID is missing.');
}

const payload = {
chat_id: chatId,
text: String(message).substring(0, 4000)
};

if (inlineKeyboard) {
payload.reply_markup = {
inline_keyboard: inlineKeyboard
};
}

const response = UrlFetchApp.fetch(
'https://api.telegram.org/bot' + token + '/sendMessage',
{
method: 'post',
contentType: 'application/json',
payload: JSON.stringify(payload),
muteHttpExceptions: true
}
);

const result = JSON.parse(response.getContentText());

if (!result.ok) {
throw new Error('Telegram send failed: ' + result.description);
}

return result.result;
}

/**
 * Generates a customer-facing Order ID for a completed Orders row.
 * Called while processStaffNotifications() holds the script lock.
 * Uses the existing Orders!A column; no new sheet or column is required.
 */
const STAFF_NOTIFICATION_BATCH_LIMIT = 10;

/**
 * Production Version 31: the Studio bot appends Orders with column A blank
 * despite instructions, so generate the collision-checked SM-XXXXXXXX ID
 * here, before the Telegram notification. Staff never assign Order IDs.
 */
function generateOrderIdIfBlank_(sheet, row, rowNumber, col) {
  if (String(row[col['Order ID']] || '').trim()) return row[col['Order ID']];
  const existing = {};
  sheet.getRange(2, col['Order ID'] + 1, Math.max(1, sheet.getLastRow() - 1), 1)
    .getDisplayValues().forEach(function (r) { existing[String(r[0] || '').trim()] = true; });
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let candidate = '';
  for (let attempt = 0; attempt < 50 && !candidate; attempt++) {
    let suffix = '';
    for (let i = 0; i < 8; i++) suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    if (!existing['SM-' + suffix]) candidate = 'SM-' + suffix;
  }
  if (!candidate) throw new Error('Could not generate a unique Order ID.');
  sheet.getRange(rowNumber, col['Order ID'] + 1).setValue(candidate);
  row[col['Order ID']] = candidate;
  return candidate;
}

/**
 * Bounded, row-isolated staff notifications.
 * Order IDs are auto-generated by the bot at order confirmation
 * (SM-XXXXXXXX) and must already be present before notification.
 * SENDING/UNKNOWN are never automatically retried because delivery may have
 * succeeded before a timeout or interrupted execution.
 */
function processStaffNotifications() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    Logger.log('Staff notification processor skipped: another run holds the lock.');
    return { attempted: 0, sent: 0, unknown: 0, errors: 0, batchLimit: STAFF_NOTIFICATION_BATCH_LIMIT };
  }

  let attempted = 0;
  let sent = 0;
  let unknown = 0;
  let errors = 0;

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error('Active spreadsheet is unavailable.');

    const configs = [
      {
        name: 'Orders',
        required: ['Order ID', 'Customer Name', 'Products', 'Total', 'Order Line Snapshot JSON'],
        fields: [
          'Order ID', 'Customer ID', 'Customer Name',
          'Telegram/User ID', 'Products', 'Quantity',
          'Subtotal', 'Delivery Fee', 'Total',
          'Address', 'Order Status'
        ]
      },
      {
        name: 'Payments',
        required: ['Payment ID', 'Order ID', 'Amount', 'Payment Status'],
        fields: [
          'Payment ID', 'Order ID', 'Amount', 'Currency',
          'Payment Method', 'Proof Reference', 'Payment Status'
        ]
      }
    ];

    for (const config of configs) {
      if (attempted >= STAFF_NOTIFICATION_BATCH_LIMIT) break;

      try {
        const sheet = ss.getSheetByName(config.name);
        if (!sheet) throw new Error('Missing sheet: ' + config.name);

        const lastRow = sheet.getLastRow();
        const lastCol = sheet.getLastColumn();
        if (lastRow < 2 || lastCol < 1) continue;

        const headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
        const col = {};
        headers.forEach((header, index) => {
          col[String(header).trim()] = index;
        });

        config.fields.concat(config.required).forEach(header => {
          if (col[header] === undefined) {
            throw new Error(config.name + ': Missing header ' + header);
          }
        });
        if (col['Notification Sent'] === undefined || col['Notified At'] === undefined) {
          throw new Error(config.name + ': Notification tracking columns are missing.');
        }

        const sentCol = col['Notification Sent'];
        const notifiedCol = col['Notified At'];
        const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

        for (let index = 0; index < rows.length; index++) {
          if (attempted >= STAFF_NOTIFICATION_BATCH_LIMIT) break;

          const row = rows[index];
          const rowNumber = index + 2;
          const state = String(row[sentCol] || '').trim().toUpperCase();
          if (['YES', 'SENDING', 'UNKNOWN', 'ERROR'].includes(state)) continue;

          // Version 31: generate SM-XXXXXXXX when the bot left column A blank,
          // so the ID is present from the first Telegram notification.
          if (config.name === 'Orders' &&
              config.required.every(header => header === 'Order ID' ||
                String(row[col[header]] || '').trim() !== '')) {
            try { generateOrderIdIfBlank_(sheet, row, rowNumber, col); }
            catch (idError) { errors++; continue; }
          }
          const requiredForCompleteness = config.required;
          const complete = requiredForCompleteness.every(header =>
            String(row[col[header]] || '').trim() !== ''
          );
          if (!complete) continue;

          let keyboard = null;
          let message = '';
          try {
            if (config.name === 'Payments') {
              const status = String(row[col['Payment Status']] || '').trim().toUpperCase();
              if (!['PENDING', 'PENDING VERIFICATION', 'AWAITING VERIFICATION'].includes(status)) {
                continue;
              }

              const paymentId = String(row[col['Payment ID']] || '').trim();
              const confirmData = 'pay:C:' + paymentId;
              const rejectData = 'pay:R:' + paymentId;
              if (
                Utilities.newBlob(confirmData).getBytes().length > 64 ||
                Utilities.newBlob(rejectData).getBytes().length > 64
              ) {
                throw new Error('Payment ID exceeds Telegram callback data limit.');
              }
              keyboard = [[
                { text: '✅ CONFIRM', callback_data: confirmData },
                { text: '❌ REJECT', callback_data: rejectData }
              ]];
            } else {
              keyboard = buildPackingKeyboard_(row[col['Order ID']], row[col['Order Line Snapshot JSON']]);
            }

            let domesticPackingPending = config.name === 'Orders' && !!keyboard;
            if (domesticPackingPending) {
              try {
                const snap = JSON.parse(String(row[col['Order Line Snapshot JSON']] || ''));
                if (snap && snap.packingType) domesticPackingPending = false;
              } catch (_) {}
            }
            const lines = config.fields.map(header => {
              if (domesticPackingPending && header === 'Delivery Fee') {
                return 'Delivery Fee: Pending staff packing selection';
              }
              if (domesticPackingPending && header === 'Total') {
                return 'Provisional Total (goods only): ' + (String(row[col['Subtotal']] || '').trim() || '-');
              }
              const value = row[col[header]];
              return header + ': ' + (String(value || '').trim() || '-');
            });
            if (domesticPackingPending) {
              lines.push('Packing: Staff selection required');
              lines.push('Letter Pack Light: thickness ≤3cm and weight ≤4kg; Letter Pack Plus: thickness >3cm and weight ≤4kg.');
            }
            message =
              (config.name === 'Orders' ? '🛍 NEW ORDER' : '💳 PAYMENT REVIEW REQUIRED') +
              '\n\n' + lines.join('\n');
          } catch (prepareError) {
            errors++;
            try {
              sheet.getRange(rowNumber, sentCol + 1).setValue('ERROR');
            } catch (_) {}
            Logger.log(config.name + ' row ' + rowNumber + ': notification preparation failed; manual review required. ' +
              String(prepareError && prepareError.message || prepareError).substring(0, 300));
            continue;
          }

          attempted++;
          try {
            sheet.getRange(rowNumber, sentCol + 1).setValue('SENDING');
            sendStaffTelegram_(message, keyboard);
            sheet.getRange(rowNumber, notifiedCol + 1).setValue(new Date());
            sheet.getRange(rowNumber, sentCol + 1).setValue('YES');
            sent++;
          } catch (sendError) {
            try {
              sheet.getRange(rowNumber, sentCol + 1).setValue('UNKNOWN');
            } catch (stateError) {
              Logger.log(config.name + ' row ' + rowNumber + ': could not persist UNKNOWN state.');
            }
            unknown++;
            Logger.log(config.name + ' row ' + rowNumber + ': delivery outcome requires manual review; no retry will occur. ' +
              String(sendError && sendError.message || sendError).substring(0, 300));
          }
        }
      } catch (configError) {
        errors++;
        Logger.log(config.name + ' notification scan failed; continuing with the next sheet. ' +
          String(configError && configError.message || configError).substring(0, 300));
      }
    }

    const summary = {
      attempted: attempted,
      sent: sent,
      unknown: unknown,
      errors: errors,
      batchLimit: STAFF_NOTIFICATION_BATCH_LIMIT,
      limitReached: attempted >= STAFF_NOTIFICATION_BATCH_LIMIT
    };
    Logger.log('Staff notification batch summary: ' + JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}
function checkNotificationSetup() {
const props = PropertiesService.getScriptProperties();
const ss = SpreadsheetApp.getActiveSpreadsheet();

Logger.log('STAFF_BOT_TOKEN configured: ' +
Boolean(props.getProperty('STAFF_BOT_TOKEN')));
Logger.log('CHAT_ID configured: ' +
Boolean(props.getProperty('CHAT_ID')));

['Orders', 'Payments'].forEach(name => {
const sheet = ss.getSheetByName(name);

if (!sheet) {
  Logger.log(name + ': MISSING');
  return;
}

Logger.log(name + ' data rows: ' +
  Math.max(0, sheet.getLastRow() - 1));

Logger.log(name + ' tracking columns: ' +
  ['Notification Sent', 'Notified At'].every(h =>
    sheet.getRange(1, 1, 1, sheet.getLastColumn())
      .getDisplayValues()[0].includes(h)
  ));
});
}

function telegramApi_(method, payload) {
const token = PropertiesService.getScriptProperties()
.getProperty('STAFF_BOT_TOKEN');

if (!token) {
throw new Error('STAFF_BOT_TOKEN is missing.');
}

const response = UrlFetchApp.fetch(
'https://api.telegram.org/bot' + token + '/' + method,
{
method: 'post',
contentType: 'application/json',
payload: JSON.stringify(payload),
muteHttpExceptions: true
}
);

const result = JSON.parse(response.getContentText());

if (!result.ok) {
throw new Error(
'Telegram ' + method + ' failed: ' + result.description
);
}

return result.result;
}

function doPost(e) {
  const readOnlyDiagnosticResponse = maybeHandleReadOnlyOrderDiagnostic_(e);
  if (readOnlyDiagnosticResponse) return readOnlyDiagnosticResponse;
  PropertiesService.getScriptProperties()
  .setProperty('LAST_WEBHOOK_HIT', new Date().toISOString());
try {
const props = PropertiesService.getScriptProperties();
const expectedKey = props.getProperty('TELEGRAM_WEBHOOK_SECRET');

// Order IDs are auto-generated by the bot at order confirmation (SM-XXXXXXXX).
// This webhook handles handover, Meta activity, order-quote reads and Telegram callbacks.

// HUMAN HANDOVER WEBHOOK
const rawBody = e && e.postData && e.postData.contents;

if (rawBody) {
let handoverData = null;

try {
handoverData = JSON.parse(rawBody);
} catch (parseError) {
handoverData = null;
}

if (
handoverData &&
handoverData.event === 'human_handover'
) {
const handoverSecret =
props.getProperty('HANDOVER_WEBHOOK_SECRET');

const receivedSecret = String(
  handoverData.secret ||
  (e && e.parameter && (
    e.parameter.secret ||
    e.parameter['X-Api-Key'] ||
    e.parameter['x-api-key']
  )) ||
  ''
);

props.setProperty(
  'HANDOVER_DEBUG',
  JSON.stringify({
    storedSecretExists: !!handoverSecret,
    receivedParameterExists: !!receivedSecret,
    secretMatches: !!handoverSecret &&
      receivedSecret === handoverSecret,
    parameterNames: e && e.parameter
      ? Object.keys(e.parameter)
      : []
  })
);

const sharedSecret = props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET');
if (
  (!handoverSecret || receivedSecret !== handoverSecret) &&
  (!sharedSecret || receivedSecret !== sharedSecret)
) {
  throw new Error('Unauthorized handover request.');
}

sendStaffTelegram_(
  '🔔 HUMAN HANDOVER NOTIFICATION\n\n' +
  'AI က Customer တစ်ယောက်ကို Admin ဆီ လွှဲထားပါတယ်။\n\n' +
  'ကျေးဇူးပြုပြီး Messenger မှာ စစ်ဆေးပေးပါ။'
);

return ContentService
  .createTextOutput(JSON.stringify({
    success: true,
    event: 'human_handover'
  }))
  .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'meta_messenger_activity') {
  const result = handleMetaMessengerActivity_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'meta_payment_proof') {
  const result = handleMetaPaymentProof_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'get_verified_invoice_data') {
  const result = getVerifiedInvoiceData_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'get_order_quote_for_messenger') {
  const result = getVerifiedOrderQuoteForMessenger_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'get_messenger_activity') {
  const result = getMessengerActivity_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'capture_test_recipient') {
  const result = captureTestRecipient_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'get_test_recipient_psid') {
  const result = getTestRecipientPsid_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

if (handoverData && handoverData.event === 'get_product_image_data') {
  const result = getProductImageData_(handoverData);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
}

// Version 32: accept the webhook secret as ?key= OR ?secret=.
if (
  !expectedKey ||
  !e ||
  !e.parameter ||
  (e.parameter.key !== expectedKey && e.parameter.secret !== expectedKey)
) {
  throw new Error('Unauthorized webhook request.');
}

if (!e.postData || !e.postData.contents) {
  throw new Error('Empty webhook request.');
}

const update = JSON.parse(e.postData.contents);

if (update.callback_query) {
  handlePaymentCallback_(update.callback_query);
}

return ContentService.createTextOutput('OK');
} catch (error) {
  const props = PropertiesService.getScriptProperties();

  props.setProperty(
    'LAST_WEBHOOK_ERROR',
    new Date().toISOString() + '\n' +
    String(error.stack || error.message || error)
  );

  return ContentService.createTextOutput('ERROR');
}
}


// STAFF_ALLOWED_USER_IDS is no longer used. Payment buttons verify live group membership.

/**
 * Legacy cleanup trigger compatibility.
 * Payment screenshots are no longer stored in Drive. Keep this handler as a
 * harmless no-op so any previously installed trigger cannot trash old files.
 */
function cleanupPaymentProofsOlderThan7Days() {
  Logger.log('Payment-proof Drive cleanup disabled. Existing files were not modified.');
  return { success: true, disabled: true, filesModified: 0 };
}

function checkPaymentProofCleanupSetup() {
  const triggerCount = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === 'cleanupPaymentProofsOlderThan7Days';
  }).length;
  return {
    driveProofStorageEnabled: false,
    legacyCleanupTriggerCount: triggerCount
  };
}

/**
 * Optional manual migration helper. It removes only the obsolete payment-proof
 * cleanup trigger; it does not delete any Drive folder, file, or Script Property.
 */
function removePaymentProofCleanupTrigger() {
  const triggers = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === 'cleanupPaymentProofsOlderThan7Days';
  });
  triggers.forEach(function (trigger) { ScriptApp.deleteTrigger(trigger); });
  return { success: true, removedTriggers: triggers.length, driveFilesModified: 0 };
}

function isAllowedMetaImageUrl_(imageUrl) {
  const match = /^https:\/\/([^\/?#]+)\//i.exec(String(imageUrl || '').trim());
  if (!match) return false;
  const host = match[1].toLowerCase().split(':')[0];
  return host === 'fbcdn.net' || host.endsWith('.fbcdn.net') ||
    host === 'fbsbx.com' || host.endsWith('.fbsbx.com');
}

function sendTelegramPhoto_(blob, caption) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('STAFF_BOT_TOKEN');
  const chatId = props.getProperty('CHAT_ID');
  if (!token || !chatId) throw new Error('STAFF_BOT_TOKEN or CHAT_ID is missing.');

  const payload = { chat_id: chatId, photo: blob, caption: String(caption || '').substring(0, 1024) };
  let response;
  try {
    response = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token + '/sendPhoto',
      { method: 'post', payload: payload, muteHttpExceptions: true }
    );
  } catch (networkError) {
    const uncertain = new Error('Telegram sendPhoto network outcome is uncertain: ' +
      String(networkError.message || networkError).substring(0, 400));
    uncertain.deliveryUncertain = true;
    throw uncertain;
  }

  let result = {};
  try { result = JSON.parse(response.getContentText() || '{}'); } catch (_) {}
  const status = response.getResponseCode();
  if (status < 200 || status >= 300 || !result.ok) {
    const error = new Error('Telegram sendPhoto failed: ' +
      String(result.description || response.getContentText()).substring(0, 500));
    if (status >= 200 && status < 300) error.deliveryUncertain = true;
    throw error;
  }
  return result.result;
}

/**
 * Receives a Meta-verified image attachment, matches it to one unique pending
 * payment where possible, and forwards the actual image bytes directly to the
 * private staff Telegram group. It never stores the screenshot in Google Drive.
 * A screenshot is never treated as payment confirmation.
 */
/**
 * Payment-proof helpers. All writes are protected by the caller's ScriptLock.
 * A proof is eligible for a review card only after its Telegram photo is confirmed.
 */
function paymentProofHeaderMap_(headers, required, sheetName) {
  const map = {};
  const duplicates = [];
  headers.forEach(function (value, index) {
    const name = String(value || '').trim();
    if (!name) return;
    if (map[name] !== undefined) duplicates.push(name);
    else map[name] = index;
  });
  const missing = required.filter(function (name) { return map[name] === undefined; });
  if (duplicates.length || missing.length) {
    throw new Error(sheetName + ' header validation failed. Missing: ' +
      missing.join(', ') + '; duplicates: ' + duplicates.join(', '));
  }
  return map;
}

function paymentProofTrustedMoney_(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : NaN;
  const cleaned = String(value == null ? '' : value)
    .replace(/,/g, '')
    .replace(/ks|mmk|¥|ကျပ်|ယန်း/gi, '')
    .trim();
  if (!cleaned) return NaN;
  const number = Number(cleaned);
  return Number.isSafeInteger(number) ? number : NaN;
}

function paymentProofHasToken_(value, token) {
  return String(value || '').split(/[;\n]+/).some(function (part) {
    return String(part || '').trim() === token;
  });
}

/**
 * Select exactly one non-terminal order for this verified Messenger PSID and
 * validate the immutable Orders!T snapshot before using its amount/currency.
 */
function findActivePaymentProofOrder_(ss, psid) {
  const sheet = ss.getSheetByName('Orders');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 20) {
    return { matched: false, reason: 'orders_sheet_or_snapshot_unavailable' };
  }
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
  const col = paymentProofHeaderMap_(headers, [
    'Order ID', 'Customer Name', 'Subtotal', 'Delivery Fee', 'Total',
    'Order Status', 'Messenger PSID', 'Order Line Snapshot JSON'
  ], 'Orders');
  if (col['Order Line Snapshot JSON'] !== 19) {
    return { matched: false, reason: 'order_snapshot_not_in_column_T' };
  }

  const lastRow = sheet.getLastRow();
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const display = sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues();
  const terminal = {
    CONFIRMED: true, PAID: true, CANCELLED: true, CANCELED: true,
    COMPLETED: true, DELIVERED: true, REJECTED: true, CLOSED: true,
    REFUNDED: true
  };
  const active = [];
  values.forEach(function (row, index) {
    if (String(display[index][col['Messenger PSID']] || '').trim() !== psid) return;
    const status = String(display[index][col['Order Status']] || '').trim().toUpperCase();
    if (!status || terminal[status]) return;
    active.push({ rowNumber: index + 2, values: row, display: display[index], status: status });
  });
  if (active.length !== 1) {
    return {
      matched: false,
      reason: active.length === 0 ? 'no_active_order_for_psid' : 'multiple_active_orders_for_psid',
      activeOrderCount: active.length
    };
  }

  const order = active[0];
  const orderId = String(order.display[col['Order ID']] || '').trim();
  if (!orderId) return { matched: false, reason: 'active_order_id_missing' };
  const idMatches = display.filter(function (row) {
    return String(row[col['Order ID']] || '').trim() === orderId;
  }).length;
  if (idMatches !== 1) return { matched: false, reason: 'order_id_not_unique' };

  const snapshotText = String(order.values[col['Order Line Snapshot JSON']] || '').trim();
  if (!snapshotText) return { matched: false, reason: 'order_snapshot_missing', orderId: orderId };
  let snapshot;
  try { snapshot = JSON.parse(snapshotText); }
  catch (_) { return { matched: false, reason: 'order_snapshot_invalid_json', orderId: orderId }; }

  const domesticSizeOrder = !!snapshot &&
    snapshot.version === 2 &&
    snapshot.deliveryMode === 'JP_DOMESTIC_SIZE';
  const legacyPerKgOrder = !!snapshot &&
    snapshot.version === 1 &&
    snapshot.deliveryMode === 'JP_MYANMAR_PER_KG';

  if (!snapshot || (!domesticSizeOrder && !legacyPerKgOrder) ||
      !Array.isArray(snapshot.lines) || snapshot.lines.length < 1 || snapshot.lines.length > 100 ||
      (snapshot.currency !== 'Ks' && snapshot.currency !== '¥') ||
      typeof snapshot.capturedAt !== 'string' || !snapshot.capturedAt.trim() ||
      !snapshot.deliveryRoute || !String(snapshot.deliveryRoute.destination || '').trim() ||
      !Number.isFinite(snapshot.deliveryFee) || snapshot.deliveryFee < 0 ||
      !Number.isSafeInteger(snapshot.goodsSubtotal) || snapshot.goodsSubtotal <= 0 ||
      !Number.isFinite(snapshot.totalWeightKg) || snapshot.totalWeightKg <= 0 ||
      !Number.isSafeInteger(snapshot.billableWeightKg) || snapshot.billableWeightKg <= 0 ||
      !Number.isSafeInteger(snapshot.total) || snapshot.total <= 0) {
    return { matched: false, reason: 'order_snapshot_invalid_shape', orderId: orderId };
  }

  if (domesticSizeOrder) {
    const allowedPacking = ['60 Size','80 Size','100 Size','120 Size','140 Size','160 Size','170 Size','Letter Pack Light','Letter Pack Plus'];
    if (!isCanonicalJapanesePrefecture_(snapshot.deliveryRoute.origin) ||
        !isCanonicalJapanesePrefecture_(snapshot.deliveryRoute.destination) ||
        !String(snapshot.destinationCity || '').trim() ||
        !String(snapshot.deliveryRoute.routeCode || '').trim() ||
        !allowedPacking.includes(snapshot.packingType) ||
        !Number.isSafeInteger(snapshot.baseDeliveryFee) || snapshot.baseDeliveryFee <= 0 ||
        typeof snapshot.freeDelivery !== 'boolean') {
      return { matched: false, reason: 'domestic_packing_data_missing', orderId: orderId };
    }
  } else if (!String(snapshot.deliveryRoute.origin || '').trim() ||
      !String(snapshot.deliveryRoute.routeCode || '').trim() ||
      !Number.isFinite(snapshot.deliveryRatePerKg) || snapshot.deliveryRatePerKg <= 0) {
    return { matched: false, reason: 'per_kg_route_missing', orderId: orderId };
  }

  let subtotal = 0;
  let totalWeightKg = 0;
  for (let i = 0; i < snapshot.lines.length; i++) {
    const line = snapshot.lines[i];
    if (!line || !String(line.sku || '').trim() ||
        !String(line.productName || '').trim() ||
        !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
        !Number.isSafeInteger(line.unitPrice) || line.unitPrice <= 0 ||
        !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0 ||
        line.currency !== snapshot.currency || typeof line.sale !== 'boolean') {
      return { matched: false, reason: 'order_snapshot_invalid_line', orderId: orderId };
    }
    subtotal += line.quantity * line.unitPrice;
    totalWeightKg += line.quantity * line.unitWeightKg;
  }
  const billableWeightKg = Math.ceil(totalWeightKg);
  let expectedDeliveryFee;
  if (domesticSizeOrder) {
    if ((snapshot.packingType === 'Letter Pack Light' || snapshot.packingType === 'Letter Pack Plus') &&
        totalWeightKg > 4) {
      return { matched: false, reason: 'letter_pack_weight_exceeded', orderId: orderId };
    }
    const eligibleFreeDelivery = isEligibleDomesticFreeDelivery_(snapshot.currency, snapshot.lines, subtotal);
    if (snapshot.freeDelivery !== eligibleFreeDelivery) {
      return { matched: false, reason: 'domestic_free_delivery_flag_invalid', orderId: orderId };
    }
    const option = packingOptionByLabel_(snapshot.packingType);
    const rates = ss.getSheetByName('Delivery Rate');
    if (!option || !rates) return { matched: false, reason: 'domestic_rate_source_missing', orderId: orderId };
    let verifiedBaseFee;
    try {
      verifiedBaseFee = getDomesticPackingFee_(
        rates, snapshot.deliveryRoute.origin, snapshot.deliveryRoute.destination, snapshot.destinationCity,
        option, snapshot.currency
      ).fee;
    } catch (_) {
      return { matched: false, reason: 'domestic_rate_revalidation_failed', orderId: orderId };
    }
    if (verifiedBaseFee !== snapshot.baseDeliveryFee) {
      return { matched: false, reason: 'domestic_base_fee_mismatch', orderId: orderId };
    }
    expectedDeliveryFee = eligibleFreeDelivery ? 0 : verifiedBaseFee;
  } else {
    // Japan → Myanmar per-kilogram routes always charge the verified A:F rate.
    expectedDeliveryFee = billableWeightKg * snapshot.deliveryRatePerKg;
  }
  if (Math.abs(subtotal - snapshot.goodsSubtotal) > 0.000001 ||
      Math.abs(totalWeightKg - snapshot.totalWeightKg) > 0.000001 ||
      billableWeightKg !== snapshot.billableWeightKg ||
      Math.abs(expectedDeliveryFee - snapshot.deliveryFee) > 0.000001 ||
      Math.abs(subtotal + expectedDeliveryFee - snapshot.total) > 0.000001) {
    return { matched: false, reason: 'order_snapshot_totals_invalid', orderId: orderId };
  }

  if (paymentProofTrustedMoney_(order.display[col['Subtotal']]) !== snapshot.goodsSubtotal ||
      paymentProofTrustedMoney_(order.display[col['Delivery Fee']]) !== snapshot.deliveryFee ||
      paymentProofTrustedMoney_(order.display[col['Total']]) !== snapshot.total) {
    return { matched: false, reason: 'order_sheet_totals_mismatch', orderId: orderId };
  }

  return {
    matched: true,
    orderId: orderId,
    customerName: String(order.display[col['Customer Name']] || '').trim(),
    orderRowNumber: order.rowNumber,
    currency: snapshot.currency,
    amount: snapshot.total,
    snapshot: snapshot
  };
}

/**
 * Finds one existing pending payment or creates one durable, not-yet-notifiable
 * payment row. The inbound Meta message ID is stored before photo delivery so
 * retries cannot create duplicate rows.
 */
function preparePaymentProofRow_(sheet, headers, order, messageId) {
  const required = [
    'Payment ID', 'Order ID', 'Amount', 'Currency', 'Payment Method',
    'Proof Reference', 'Payment Status', 'Verified By', 'Verified At',
    'Notification Sent', 'Notified At', 'Invoice Status',
    'Invoice File Key', 'Invoice Sent At', 'Invoice Error', 'Meta Message ID'
  ];
  const col = paymentProofHeaderMap_(headers, required, 'Payments');
  const lastRow = sheet.getLastRow();
  const rows = lastRow >= 2
    ? sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues()
    : [];
  const marker = 'META_MESSAGE_ID:' + messageId;
  const matchingMarker = [];
  const orderRows = [];

  rows.forEach(function (row, index) {
    const rowOrderId = String(row[col['Order ID']] || '').trim();
    const reference = String(row[col['Proof Reference']] || '');
    if (paymentProofHasToken_(reference, marker)) {
      matchingMarker.push({ rowNumber: index + 2, row: row });
    }
    if (rowOrderId === order.orderId) {
      orderRows.push({ rowNumber: index + 2, row: row });
    }
  });

  if (matchingMarker.length > 1) throw new Error('Meta message ID is already linked to multiple Payments rows.');
  if (matchingMarker.length === 1) {
    const found = matchingMarker[0];
    if (String(found.row[col['Order ID']] || '').trim() !== order.orderId) {
      throw new Error('Meta message ID is linked to a different Order ID.');
    }
    const status = String(found.row[col['Payment Status']] || '').trim().toUpperCase();
    if (status === 'PROOF DELIVERY UNCERTAIN') {
      throw new Error('Previous Telegram photo delivery is uncertain; manual review is required.');
    }
    const hasTelegramReference = String(found.row[col['Proof Reference']] || '')
      .split(/[;\n]+/).some(function (part) {
        return String(part || '').trim().indexOf('TELEGRAM_MESSAGE_ID:') === 0;
      });
    if ((status === 'PAID' || status === 'REJECTED') && !hasTelegramReference) {
      throw new Error('The matching payment is already terminal and has no confirmed Telegram proof reference.');
    }
    if (hasTelegramReference) {
      return {
        rowNumber: found.rowNumber, columns: col, alreadyDelivered: true,
        amount: order.amount, currency: order.currency
      };
    }
    return {
      rowNumber: found.rowNumber, columns: col, alreadyDelivered: false,
      amount: order.amount, currency: order.currency
    };
  }

  const pendingStatuses = ['PENDING', 'PENDING VERIFICATION', 'AWAITING VERIFICATION'];
  const pending = orderRows.filter(function (entry) {
    return pendingStatuses.indexOf(String(entry.row[col['Payment Status']] || '').trim().toUpperCase()) >= 0;
  });
  const paid = orderRows.filter(function (entry) {
    return String(entry.row[col['Payment Status']] || '').trim().toUpperCase() === 'PAID';
  });
  const unresolvedProof = orderRows.filter(function (entry) {
    return ['PROOF DELIVERY PENDING', 'PROOF DELIVERY UNCERTAIN'].indexOf(
      String(entry.row[col['Payment Status']] || '').trim().toUpperCase()
    ) >= 0;
  });
  if (paid.length) throw new Error('This Order ID already has a Paid payment record.');
  if (unresolvedProof.length) throw new Error('This order has an unresolved earlier proof-delivery attempt.');
  if (pending.length > 1) throw new Error('Multiple pending Payments rows exist for this Order ID.');

  if (pending.length === 1) {
    const existing = pending[0];
    if (paymentProofTrustedMoney_(existing.row[col['Amount']]) !== order.amount ||
        String(existing.row[col['Currency']] || '').trim() !== order.currency) {
      throw new Error('Existing pending payment amount/currency does not match the immutable order snapshot.');
    }
    const oldReference = String(existing.row[col['Proof Reference']] || '').trim();
    const newReference = paymentProofHasToken_(oldReference, marker)
      ? oldReference : (oldReference ? oldReference + '\n' + marker : marker);
    sheet.getRange(existing.rowNumber, col['Proof Reference'] + 1).setValue(newReference);
    if (!String(existing.row[col['Payment Method']] || '').trim()) {
      sheet.getRange(existing.rowNumber, col['Payment Method'] + 1)
        .setValue('Customer screenshot submitted; method unverified');
    }
    return {
      rowNumber: existing.rowNumber, columns: col, alreadyDelivered: false,
      amount: order.amount, currency: order.currency
    };
  }

  const paymentId = 'PAY-' + Utilities.getUuid().replace(/-/g, '');
  if (rows.some(function (row) { return String(row[col['Payment ID']] || '').trim() === paymentId; })) {
    throw new Error('Generated Payment ID collision; no row was created.');
  }
  const newRow = new Array(headers.length).fill('');
  newRow[col['Payment ID']] = paymentId;
  newRow[col['Order ID']] = order.orderId;
  newRow[col['Amount']] = order.amount;
  newRow[col['Currency']] = order.currency;
  newRow[col['Payment Method']] = 'Customer screenshot submitted; method unverified';
  newRow[col['Proof Reference']] = marker;
  newRow[col['Payment Status']] = 'PROOF DELIVERY PENDING';
  sheet.getRange(lastRow + 1, 1, 1, headers.length).setValues([newRow]);
  return {
    rowNumber: lastRow + 1, columns: col, alreadyDelivered: false,
    amount: order.amount, currency: order.currency, created: true
  };
}

function findLatestPendingPaymentProofOrder_(ss, psid) {
  const sheet = ss.getSheetByName('Orders');
  if (!sheet || sheet.getLastRow() < 2) return { matched: false, reason: 'orders_unavailable' };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  const col = paymentProofHeaderMap_(headers, [
    'Order ID', 'Customer Name', 'Total', 'Order Status',
    'Messenger PSID', 'Order Line Snapshot JSON'
  ], 'Orders');
  const display = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getDisplayValues();
  for (let i = display.length - 1; i >= 0; i--) {
    const row = display[i];
    if (String(row[col['Order Status']] || '').trim().toUpperCase() !== 'PENDING') continue;
    const orderId = String(row[col['Order ID']] || '').trim();
    const total = paymentProofTrustedMoney_(row[col['Total']]);
    let snapshot = null;
    try { snapshot = JSON.parse(String(row[col['Order Line Snapshot JSON']] || '')); } catch (_) {}
    if (!orderId || !(total > 0) || !snapshot || !snapshot.packingType) continue;
    // Backfill blank PSID with the proof sender.
    if (!String(row[col['Messenger PSID']] || '').trim()) {
      sheet.getRange(i + 2, col['Messenger PSID'] + 1).setValue(psid);
    }
    // Reuse the strict validator by temporarily matching on this PSID.
    const strict = findActivePaymentProofOrder_(ss, psid);
    if (strict.matched && strict.orderId === orderId) return strict;
    return {
      matched: true, orderId: orderId,
      customerName: String(row[col['Customer Name']] || '').trim(),
      amount: total, currency: snapshot.currency || '¥',
      fallback: 'latest_pending'
    };
  }
  return { matched: false, reason: 'no_pending_packed_order' };
}

function handleMetaPaymentProof_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET');
  if (!expectedSecret || String(payload && payload.secret || '') !== expectedSecret) {
    throw new Error('Unauthorized Meta payment-proof relay.');
  }

  const psid = String(payload && payload.psid || '').trim();
  const imageUrl = String(payload && payload.imageUrl || '').trim();
  const messageId = String(payload && payload.messageId || '').trim();
  const timestamp = Date.parse(String(payload && payload.timestamp || ''));
  if (!/^\d{5,30}$/.test(psid)) throw new Error('Invalid Messenger PSID.');
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > Date.now() + 5 * 60 * 1000) {
    throw new Error('Invalid or future Meta payment-proof timestamp.');
  }
  if (!isAllowedMetaImageUrl_(imageUrl)) throw new Error('Payment proof URL is not an approved Meta CDN URL.');
  if (!messageId || !/^[A-Za-z0-9_.:-]{1,200}$/.test(messageId)) throw new Error('A valid Meta message ID is required for deduplication.');

  const dedupeKey = 'META_PAYMENT_PROOF_' + messageId.replace(/[^A-Za-z0-9_-]/g, '_').substring(0, 120);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Payment-proof processing is busy.');

  try {
    const prior = props.getProperty(dedupeKey);
    if (prior && prior !== 'FAILED_RETRYABLE') {
      if (prior === 'DELIVERY_UNCERTAIN' || prior === 'STORED_TELEGRAM_FAILED') {
        return {
          success: false, duplicate: true, status: prior, manualReviewRequired: true,
          message: 'Telegram delivery outcome is uncertain; do not resend automatically.'
        };
      }
      return { success: true, duplicate: true, status: prior, proofSavedToDrive: false };
    }
    props.setProperty(dedupeKey, 'PROCESSING');

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error('The active Production spreadsheet is unavailable.');

    let order = { matched: false, reason: 'order_not_matched' };
    let pendingPayment = null;
    let proofCell = null;
    let amountText = '';
    let currencyText = '';
    let orderId = '';
    let customerName = '';

    try {
      order = findActivePaymentProofOrder_(ss, psid);
      if (!order.matched) {
        // Version 42 fallback: latest Pending order with packing + total.
        // RISK: can match the wrong customer when several are active; also
        // any Messenger image is treated as payment proof. Test workaround.
        order = findLatestPendingPaymentProofOrder_(ss, psid);
      }
      if (order.matched) {
        orderId = order.orderId;
        customerName = order.customerName;
        amountText = String(order.amount);
        currencyText = order.currency;
        const paymentSheet = ss.getSheetByName('Payments');
        if (!paymentSheet) throw new Error('Payments sheet is missing.');
        const paymentHeaders = paymentSheet.getRange(1, 1, 1, paymentSheet.getLastColumn())
          .getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
        pendingPayment = preparePaymentProofRow_(paymentSheet, paymentHeaders, order, messageId);
        proofCell = paymentSheet.getRange(pendingPayment.rowNumber,
          pendingPayment.columns['Proof Reference'] + 1);
      }
    } catch (matchError) {
      Logger.log('Payment proof could not be linked automatically: ' +
        String(matchError.message || matchError));
      pendingPayment = null;
      proofCell = null;
    }

    if (pendingPayment && pendingPayment.alreadyDelivered) {
      props.setProperty(dedupeKey, 'SENT');
      return {
        success: true, duplicate: true, status: 'SENT', telegramSent: true,
        paymentRowLinked: true, orderId: orderId, alreadyDelivered: true
      };
    }

    // Download only into memory, validate, then forward directly to Telegram.
    const imageResponse = UrlFetchApp.fetch(imageUrl, {
      method: 'get', followRedirects: true, muteHttpExceptions: true
    });
    const httpCode = imageResponse.getResponseCode();
    if (httpCode !== 200) throw new Error('Meta image download failed. HTTP ' + httpCode);

    const responseHeaders = imageResponse.getHeaders();
    const contentType = String(responseHeaders['Content-Type'] || responseHeaders['content-type'] || '')
      .split(';')[0].trim().toLowerCase();
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw new Error('Only JPEG and PNG payment screenshots are accepted for Telegram photo delivery.');
    }
    const contentLength = Number(responseHeaders['Content-Length'] || responseHeaders['content-length'] || 0);
    if (contentLength > 10 * 1024 * 1024) throw new Error('Payment screenshot exceeds Telegram photo size limit.');
    const blob = imageResponse.getBlob();
    const bytes = blob.getBytes();
    if (!bytes || !bytes.length || bytes.length > 10 * 1024 * 1024) {
      throw new Error('Payment image must be between 1 byte and 10 MB for Telegram photo delivery.');
    }

    const caption = '💳 PAYMENT PROOF RECEIVED' +
      '\nOrder ID: ' + (orderId || 'UNMATCHED - STAFF REVIEW REQUIRED') +
      (customerName ? '\nCustomer: ' + customerName : '') +
      (amountText ? '\nExpected Amount: ' + amountText + (currencyText ? ' ' + currencyText : '') : '') +
      '\nMessenger PSID ending: ****' + psid.slice(-4) +
      '\nPayment row matched: ' + (pendingPayment ? 'Yes' : 'No, manual matching required') +
      '\nStatus: Awaiting staff verification. Screenshot alone is not payment confirmation.';

    let telegramMessageId = '';
    let telegramDelivered = false;
    try {
      const sent = sendTelegramPhoto_(blob, caption);
      telegramMessageId = String(sent && sent.message_id || '');
      if (!telegramMessageId) {
        const uncertain = new Error('Telegram accepted the request but returned no message ID.');
        uncertain.deliveryUncertain = true;
        throw uncertain;
      }
      telegramDelivered = true;
    } catch (telegramError) {
      const uncertain = telegramError && telegramError.deliveryUncertain === true;
      props.setProperty(dedupeKey, uncertain ? 'DELIVERY_UNCERTAIN' : 'FAILED_RETRYABLE');
      if (pendingPayment && !uncertain) {
        try {
          const statusCell = pendingPayment.columns['Payment Status'] + 1;
          ss.getSheetByName('Payments').getRange(pendingPayment.rowNumber, statusCell)
            .setValue('PROOF DELIVERY PENDING');
        } catch (_) {}
      }
      if (pendingPayment && uncertain) {
        try {
          ss.getSheetByName('Payments').getRange(pendingPayment.rowNumber,
            pendingPayment.columns['Payment Status'] + 1).setValue('PROOF DELIVERY UNCERTAIN');
        } catch (_) {}
      }
      try {
        sendStaffTelegram_(
          '⚠️ PAYMENT PROOF PHOTO WAS NOT CONFIRMED IN TELEGRAM' +
          '\nOrder ID: ' + (orderId || 'UNMATCHED') +
          '\nDelivery state: ' + (uncertain ? 'UNCERTAIN - manual review; automatic resend blocked' : 'RETRYABLE - webhook retry may resend') +
          '\nReason: ' + String(telegramError.message || telegramError).substring(0, 300) +
          '\nNo Google Drive copy was saved.'
        );
      } catch (_) {}
      throw telegramError;
    }

    let paymentRowLinked = false;
    if (proofCell && pendingPayment) {
      try {
        const oldReference = String(proofCell.getDisplayValue() || '').trim();
        const telegramReference = 'TELEGRAM_MESSAGE_ID:' + telegramMessageId;
        if (!paymentProofHasToken_(oldReference, telegramReference)) {
          proofCell.setValue(oldReference ? oldReference + '\n' + telegramReference : telegramReference);
        }
        const paymentSheet = ss.getSheetByName('Payments');
        const statusCell = paymentSheet.getRange(pendingPayment.rowNumber,
          pendingPayment.columns['Payment Status'] + 1);
        const currentStatus = String(statusCell.getDisplayValue() || '').trim().toUpperCase();
        if (currentStatus === 'PROOF DELIVERY PENDING') statusCell.setValue('PENDING VERIFICATION');
        SpreadsheetApp.flush();
        paymentRowLinked = true;
      } catch (linkError) {
        props.setProperty(dedupeKey, 'DELIVERY_UNCERTAIN');
        Logger.log('Telegram photo delivered, but Payment row could not be updated: ' +
          String(linkError.message || linkError));
        try {
          sendStaffTelegram_('⚠️ PAYMENT PROOF PHOTO WAS DELIVERED, BUT THE PAYMENT ROW COULD NOT BE UPDATED.' +
            '\nOrder ID: ' + (orderId || 'UNMATCHED') +
            '\nTelegram message ID: ' + telegramMessageId +
            '\nPlease match it manually. No Google Drive copy was saved.');
        } catch (_) {}
        return {
          success: false, telegramSent: true, paymentRowLinked: false,
          manualReviewRequired: true, orderId: orderId || null
        };
      }
    }

    props.setProperty(dedupeKey, 'SENT');
    return {
      success: true, proofSavedToDrive: false, telegramSent: telegramDelivered,
      paymentRowLinked: paymentRowLinked, orderId: orderId || null,
      telegramMessageId: telegramMessageId,
      paymentStatus: paymentRowLinked ? 'PENDING VERIFICATION' : null,
      matchReason: order.matched ? null : order.reason
    };
  } catch (error) {
    if (props.getProperty(dedupeKey) === 'PROCESSING') {
      props.setProperty(dedupeKey, 'FAILED_RETRYABLE');
    }
    Logger.log('Meta payment proof processing failed: ' + String(error.message || error));
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function handleMetaMessengerActivity_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET');
  const receivedSecret = String(payload && payload.secret || '');

  if (!expectedSecret || receivedSecret !== expectedSecret) {
    throw new Error('Unauthorized Meta activity relay.');
  }

  const events = Array.isArray(payload.events) ? payload.events : [];
  if (events.length > 100) {
    throw new Error('Too many Meta activity events in one request.');
  }

  const latestByPsid = {};
  const orderIdByPsid = {};
  events.forEach(function(event) {
    const psid = String(event && event.psid || '').trim();
    const timestamp = Date.parse(String(event && event.timestamp || ''));
    if (!/^\d{5,30}$/.test(psid) || !Number.isFinite(timestamp)) return;
    if (!latestByPsid[psid] || timestamp > latestByPsid[psid].getTime()) {
      latestByPsid[psid] = new Date(timestamp);
    }
    const orderId = String(event && event.orderId || '').trim();
    if (/^SM-[A-Z0-9]{8}$/.test(orderId)) orderIdByPsid[psid] = orderId;
  });

  const psids = Object.keys(latestByPsid);
  if (psids.length) {
    const cache = CacheService.getScriptCache();
    psids.forEach(function (psid) {
      cache.put('META_LAST_ACTIVITY_' + psid, String(latestByPsid[psid].getTime()), 21600);
    });
  }
  if (!psids.length) {
    return { success: true, event: 'meta_messenger_activity', matchedRows: 0, updatedRows: 0 };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('Meta activity update is busy.');
  }

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Orders');
    if (!sheet) throw new Error('Orders sheet is missing.');

    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();
    if (lastRow < 2) {
      return { success: true, event: 'meta_messenger_activity', matchedRows: 0, updatedRows: 0 };
    }

    const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
    const psidColumn = headers.indexOf('Messenger PSID') + 1;
    const lastCustomerAtColumn = headers.indexOf('Last Customer At') + 1;
    if (!psidColumn || !lastCustomerAtColumn) {
      throw new Error('Orders sheet must contain Messenger PSID and Last Customer At headers.');
    }

    const rowCount = lastRow - 1;
    const psidValues = sheet.getRange(2, psidColumn, rowCount, 1).getDisplayValues();
    // Version 36: backfill blank Messenger PSID / Last Customer At when the
    // customer message contained a valid Order ID (Worker extraction).
    const orderIdColumn = headers.indexOf('Order ID') + 1;
    if (orderIdColumn) {
      const orderIdValues = sheet.getRange(2, orderIdColumn, rowCount, 1).getDisplayValues();
      Object.keys(orderIdByPsid).forEach(function (psid) {
        for (let i = 0; i < rowCount; i++) {
          if (String(orderIdValues[i][0] || '').trim() !== orderIdByPsid[psid]) continue;
          if (!String(psidValues[i][0] || '').trim()) {
            sheet.getRange(i + 2, psidColumn).setValue(psid);
            psidValues[i][0] = psid;
          }
          break;
        }
      });
    }
    const timestampRange = sheet.getRange(2, lastCustomerAtColumn, rowCount, 1);
    const timestampValues = timestampRange.getValues();
    let matchedRows = 0;
    let updatedRows = 0;

    for (let i = 0; i < rowCount; i++) {
      const rowPsid = String(psidValues[i][0] || '').trim();
      const incoming = latestByPsid[rowPsid];
      if (!incoming) continue;
      matchedRows++;

      const currentValue = timestampValues[i][0];
      const currentTime = currentValue instanceof Date
        ? currentValue.getTime()
        : Date.parse(String(currentValue || ''));

      if (!Number.isFinite(currentTime) || incoming.getTime() > currentTime) {
        timestampValues[i][0] = incoming;
        updatedRows++;
      }
    }

    if (updatedRows) timestampRange.setValues(timestampValues);

    return {
      success: true,
      event: 'meta_messenger_activity',
      matchedRows: matchedRows,
      updatedRows: updatedRows
    };
  } finally {
    lock.releaseLock();
  }
}


/**
 * Checks current Telegram group membership at click time.
 * creator, administrator and member are allowed. A restricted user is allowed
 * only while Telegram reports is_member=true. Left/kicked/unknown are denied.
 * Fail closed if Telegram API cannot verify membership.
 */
function isCurrentStaffGroupMember_(chatId, userId) {
  try {
    const numericUserId = Number(userId);
    if (!Number.isSafeInteger(numericUserId) || numericUserId <= 0) return false;
    const member = telegramApi_('getChatMember', {
      chat_id: String(chatId),
      user_id: numericUserId
    });
    if (!member || !member.status) return false;
    if (member.status === 'creator' || member.status === 'administrator' || member.status === 'member') return true;
    if (member.status === 'restricted') return member.is_member === true;
    return false;
  } catch (error) {
    Logger.log('Telegram group membership verification failed closed: ' + error.message);
    return false;
  }
}




function captureTestRecipient_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  if (!expectedSecret || String(payload && payload.secret || '') !== expectedSecret) {
    return { success:false, authorized:false, reason:'unauthorized' };
  }
  const psid = String(payload && payload.psid || '').trim();
  const profileName = String(payload && payload.profileName || '').trim();
  const normalizedName = profileName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!/^\d{5,30}$/.test(psid)) return { success:false, authorized:false, reason:'invalid_psid' };
  if (normalizedName !== 'thaeeisung' && normalizedName !== 'thaeeisungacc') {
    return { success:false, authorized:false, reason:'profile_name_not_exact_test_recipient' };
  }

  const propertyKey = 'THAE_EI_SUNG_MESSENGER_PSID';
  const existing = String(props.getProperty(propertyKey) || '').trim();
  if (existing && existing !== psid) {
    return { success:false, authorized:false, reason:'test_recipient_psid_conflict' };
  }
  props.setProperty(propertyKey, psid);
  props.setProperty('THAE_EI_SUNG_MESSENGER_PROFILE_NAME', profileName);
  props.setProperty('THAE_EI_SUNG_MESSENGER_LAST_SEEN', new Date().toISOString());
  return { success:true, authorized:true, captured:true };
}

function getTestRecipientPsid_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  if (!expectedSecret || String(payload && payload.secret || '') !== expectedSecret) {
    return { success:false, authorized:false, reason:'unauthorized' };
  }
  const psid = String(props.getProperty('THAE_EI_SUNG_MESSENGER_PSID') || '').trim();
  const profileName = String(props.getProperty('THAE_EI_SUNG_MESSENGER_PROFILE_NAME') || '').trim();
  if (!/^\d{5,30}$/.test(psid)) {
    return { success:false, authorized:false, reason:'test_recipient_not_registered' };
  }
  return { success:true, authorized:true, psid:psid, profileName:profileName };
}


/**
 * Returns the cached timestamp of the last verified inbound message for a PSID.
 * Cache TTL is 6 hours (Apps Script cache limit); no message text or profile data is stored.
 */
function getMessengerActivity_(payload) {
  const expectedSecret = String(PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  if (!expectedSecret || String(payload && payload.secret || '') !== expectedSecret) {
    return { success: false, authorized: false, reason: 'unauthorized' };
  }
  const psid = String(payload && payload.psid || '').trim();
  if (!/^\d{5,30}$/.test(psid)) return { success: false, authorized: false, reason: 'invalid_psid' };
  const cached = CacheService.getScriptCache().get('META_LAST_ACTIVITY_' + psid);
  const timestamp = Number(cached);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return { success: false, authorized: false, reason: 'activity_not_found_or_expired' };
  }
  return {
    success: true,
    authorized: true,
    psid: psid,
    lastCustomerMessageAt: new Date(timestamp).toISOString()
  };
}

/**
 * Reads one exact SKU's private Drive image. It never changes Drive permissions
 * and returns bytes only to the authenticated Worker.
 */
function getProductImageData_(payload) {
  const expectedSecret = String(PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  if (!expectedSecret || String(payload && payload.secret || '') !== expectedSecret) {
    return { success: false, authorized: false, reason: 'unauthorized' };
  }
  const sku = String(payload && payload.sku || '').trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(sku)) {
    return { success: false, authorized: false, reason: 'invalid_sku' };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss && ss.getSheetByName('Products');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 13) {
    return { success: false, authorized: false, reason: 'products_sheet_unavailable' };
  }
  const headers = sheet.getRange(1, 1, 1, 13).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim().toLowerCase(); });
  if (headers[0] !== 'sku' || (headers[1] !== 'product name' && headers[1] !== 'ပစ္စည်းအမည်') || headers[9] !== 'image url') {
    return { success: false, authorized: false, reason: 'products_headers_mismatch' };
  }

  const matches = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1)
    .createTextFinder(sku).matchEntireCell(true).findAll();
  if (matches.length !== 1) {
    return { success: false, authorized: false, reason: 'sku_not_unique' };
  }
  const row = sheet.getRange(matches[0].getRow(), 1, 1, 13).getDisplayValues()[0];
  const productName = String(row[1] || '').trim();
  const imageUrl = String(row[9] || '').trim();
  if (!productName || !imageUrl) {
    return { success: false, authorized: false, reason: 'product_image_missing' };
  }

  if (!/^https:\/\/drive\.google\.com\//i.test(imageUrl)) {
    return { success: false, authorized: false, reason: 'image_url_not_google_drive' };
  }
  const pathMatch = /\/file\/d\/([A-Za-z0-9_-]{10,})/i.exec(imageUrl);
  const queryMatch = /[?&]id=([A-Za-z0-9_-]{10,})/i.exec(imageUrl);
  const fileId = pathMatch ? pathMatch[1] : (queryMatch ? queryMatch[1] : '');
  if (!fileId) return { success: false, authorized: false, reason: 'drive_file_id_not_found' };

  let file;
  try { file = DriveApp.getFileById(fileId); }
  catch (_) { return { success: false, authorized: false, reason: 'private_drive_file_unavailable' }; }
  if (file.isTrashed()) return { success: false, authorized: false, reason: 'drive_file_trashed' };

  const mimeType = String(file.getMimeType() || '').toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/gif'].includes(mimeType)) {
    return { success: false, authorized: false, reason: 'unsupported_image_type' };
  }
  if (file.getSize() > 4 * 1024 * 1024) {
    return { success: false, authorized: false, reason: 'image_too_large' };
  }

  const blob = file.getBlob();
  const bytes = blob.getBytes();
  if (!bytes || !bytes.length || bytes.length > 4 * 1024 * 1024) {
    return { success: false, authorized: false, reason: 'image_bytes_invalid' };
  }
  return {
    success: true,
    authorized: true,
    sku: sku,
    productName: productName,
    fileName: String(file.getName() || 'product-image'),
    mimeType: mimeType,
    byteLength: bytes.length,
    base64: Utilities.base64Encode(bytes)
  };
}


/**
 * Returns invoice data only after re-reading the exact Orders snapshot and the
 * matching staff-verified Payments row. No caller-supplied invoice fields are
 * trusted. This endpoint is called only by the authenticated Cloudflare Worker.
 */
function getVerifiedInvoiceData_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '');
  const receivedSecret = String(payload && payload.secret || '');
  if (!expectedSecret || receivedSecret !== expectedSecret) {
    return { success: false, authorized: false, reason: 'unauthorized' };
  }

  const orderId = String(payload && payload.orderId || '').trim();
  const paymentId = String(payload && payload.paymentId || '').trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(orderId) ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(paymentId)) {
    return { success: false, authorized: false, reason: 'invalid_identifiers' };
  }

  // Version 35: no script lock here. The payment callback holds the script
  // lock while calling Worker -> this verification; locking again deadlocked
  // (verification_busy). Re-add only a non-deadlock guard, with retest.
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return { success: false, authorized: false, reason: 'spreadsheet_unavailable' };
    const orders = ss.getSheetByName('Orders');
    const payments = ss.getSheetByName('Payments');
    if (!orders || !payments) return { success: false, authorized: false, reason: 'required_sheet_missing' };

    const orderLastRow = orders.getLastRow();
    const orderLastCol = orders.getLastColumn();
    const paymentLastRow = payments.getLastRow();
    const paymentLastCol = payments.getLastColumn();
    if (orderLastRow < 2 || paymentLastRow < 2 || !orderLastCol || !paymentLastCol) {
      return { success: false, authorized: false, reason: 'records_not_found' };
    }

    const orderHeaders = orders.getRange(1, 1, 1, orderLastCol).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    const paymentHeaders = payments.getRange(1, 1, 1, paymentLastCol).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    const oi = {};
    const pi = {};
    orderHeaders.forEach(function (name, index) { oi[name] = index; });
    paymentHeaders.forEach(function (name, index) { pi[name] = index; });

    const requiredOrder = [
      'Order ID', 'Customer Name', 'Products', 'Quantity', 'Subtotal',
      'Delivery Fee', 'Total', 'Address', 'Order Status',
      'Order Line Snapshot JSON'
    ];
    const requiredPayment = [
      'Payment ID', 'Order ID', 'Amount', 'Currency',
      'Payment Status', 'Verified By', 'Verified At'
    ];
    if (requiredOrder.some(function (name) { return oi[name] === undefined; }) ||
        requiredPayment.some(function (name) { return pi[name] === undefined; })) {
      return { success: false, authorized: false, reason: 'required_headers_missing' };
    }
    // The immutable invoice snapshot must remain in Orders column T (20).
    if (oi['Order Line Snapshot JSON'] !== 19) {
      return { success: false, authorized: false, reason: 'snapshot_column_not_T' };
    }

    const orderMatches = orders.getRange(2, oi['Order ID'] + 1, orderLastRow - 1, 1)
      .createTextFinder(orderId).matchEntireCell(true).findAll();
    const paymentMatches = payments.getRange(2, pi['Payment ID'] + 1, paymentLastRow - 1, 1)
      .createTextFinder(paymentId).matchEntireCell(true).findAll();
    if (orderMatches.length !== 1 || paymentMatches.length !== 1) {
      return { success: false, authorized: false, reason: 'record_not_unique' };
    }

    const orderRowNumber = orderMatches[0].getRow();
    const paymentRowNumber = paymentMatches[0].getRow();
    const orderRange = orders.getRange(orderRowNumber, 1, 1, orderLastCol);
    const paymentRange = payments.getRange(paymentRowNumber, 1, 1, paymentLastCol);
    const orderValues = orderRange.getValues()[0];
    const orderDisplay = orderRange.getDisplayValues()[0];
    const paymentValues = paymentRange.getValues()[0];
    const paymentDisplay = paymentRange.getDisplayValues()[0];

    if (String(orderDisplay[oi['Order ID']] || '').trim() !== orderId ||
        String(paymentDisplay[pi['Payment ID']] || '').trim() !== paymentId ||
        String(paymentDisplay[pi['Order ID']] || '').trim() !== orderId) {
      return { success: false, authorized: false, reason: 'identifier_mismatch' };
    }
    if (String(orderDisplay[oi['Order Status']] || '').trim().toUpperCase() !== 'CONFIRMED' ||
        String(paymentDisplay[pi['Payment Status']] || '').trim().toUpperCase() !== 'PAID') {
      return { success: false, authorized: false, reason: 'order_or_payment_not_confirmed' };
    }

    const verifiedBy = String(paymentDisplay[pi['Verified By']] || '').trim();
    const verifiedAtValue = paymentValues[pi['Verified At']];
    const verifiedAtDate = verifiedAtValue instanceof Date
      ? verifiedAtValue
      : new Date(String(verifiedAtValue || paymentDisplay[pi['Verified At']] || ''));
    if (!verifiedBy || !Number.isFinite(verifiedAtDate.getTime())) {
      return { success: false, authorized: false, reason: 'staff_verification_missing' };
    }

    const snapshotText = String(orderValues[oi['Order Line Snapshot JSON']] || '').trim();
    if (!snapshotText) return { success: false, authorized: false, reason: 'order_snapshot_missing' };
    let snapshot;
    try { snapshot = JSON.parse(snapshotText); }
    catch (_) { return { success: false, authorized: false, reason: 'order_snapshot_invalid_json' }; }

    const domesticSizeOrder = !!snapshot &&
      snapshot.version === 2 &&
      snapshot.deliveryMode === 'JP_DOMESTIC_SIZE';
    const legacyPerKgOrder = !!snapshot &&
      snapshot.version === 1 &&
      (!snapshot.deliveryMode || snapshot.deliveryMode === 'JP_MYANMAR_PER_KG');

    if (!snapshot || (!domesticSizeOrder && !legacyPerKgOrder) ||
        !Array.isArray(snapshot.lines) || snapshot.lines.length < 1 || snapshot.lines.length > 100 ||
        (snapshot.currency !== 'Ks' && snapshot.currency !== '¥') ||
        typeof snapshot.capturedAt !== 'string' || !snapshot.capturedAt.trim() ||
        !snapshot.deliveryRoute || !String(snapshot.deliveryRoute.destination || '').trim() ||
        !Number.isFinite(snapshot.deliveryFee) || snapshot.deliveryFee < 0 ||
        !Number.isFinite(snapshot.goodsSubtotal) || snapshot.goodsSubtotal <= 0 ||
        !Number.isFinite(snapshot.totalWeightKg) || snapshot.totalWeightKg <= 0 ||
        !Number.isSafeInteger(snapshot.billableWeightKg) || snapshot.billableWeightKg <= 0 ||
        !Number.isFinite(snapshot.total) || snapshot.total <= 0) {
      return { success: false, authorized: false, reason: 'order_snapshot_invalid_shape' };
    }

    if (domesticSizeOrder) {
      const allowedPacking = ['60 Size','80 Size','100 Size','120 Size','140 Size','160 Size','170 Size','Letter Pack Light','Letter Pack Plus'];
      if (!String(snapshot.deliveryRoute.origin || '').trim() ||
          !String(snapshot.deliveryRoute.routeCode || '').trim() ||
          !allowedPacking.includes(snapshot.packingType) ||
          !isCanonicalJapanesePrefecture_(snapshot.deliveryRoute.origin) ||
          !isCanonicalJapanesePrefecture_(snapshot.deliveryRoute.destination) ||
          !String(snapshot.destinationCity || '').trim()) {
        return { success: false, authorized: false, reason: 'domestic_packing_or_prefecture_missing' };
      }
    } else if (!String(snapshot.deliveryRoute.origin || '').trim() ||
        !String(snapshot.deliveryRoute.routeCode || '').trim() ||
        !Number.isFinite(snapshot.deliveryRatePerKg) || snapshot.deliveryRatePerKg <= 0) {
      return { success: false, authorized: false, reason: 'per_kg_route_missing' };
    }

    let subtotal = 0;
    let totalWeightKg = 0;
    for (let index = 0; index < snapshot.lines.length; index++) {
      const line = snapshot.lines[index];
      if (!line || !String(line.sku || '').trim() ||
          !String(line.productName || '').trim() ||
          !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
          !Number.isSafeInteger(line.unitPrice) || line.unitPrice <= 0 ||
          !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0 ||
          line.currency !== snapshot.currency || typeof line.sale !== 'boolean') {
        return { success: false, authorized: false, reason: 'order_snapshot_invalid_line' };
      }
      subtotal += line.quantity * line.unitPrice;
      totalWeightKg += line.quantity * line.unitWeightKg;
    }
    const billableWeightKg = Math.ceil(totalWeightKg);
    let expectedDeliveryFee;
    if (domesticSizeOrder) {
      if ((snapshot.packingType === 'Letter Pack Light' || snapshot.packingType === 'Letter Pack Plus') &&
          totalWeightKg > 4) {
        return { success: false, authorized: false, reason: 'letter_pack_weight_exceeded' };
      }
      const eligibleDomesticFreeDelivery = isEligibleDomesticFreeDelivery_(snapshot.currency, snapshot.lines, subtotal);
      if (snapshot.freeDelivery !== eligibleDomesticFreeDelivery ||
          !Number.isSafeInteger(snapshot.baseDeliveryFee) || snapshot.baseDeliveryFee <= 0) {
        return { success: false, authorized: false, reason: 'domestic_free_delivery_or_base_fee_invalid' };
      }
      expectedDeliveryFee = eligibleDomesticFreeDelivery ? 0 : snapshot.baseDeliveryFee;
    } else if (snapshot.deliveryMode === 'JP_MYANMAR_PER_KG') {
      // New Japan → Myanmar per-kilogram orders always charge the verified A:F rate.
      expectedDeliveryFee = billableWeightKg * snapshot.deliveryRatePerKg;
    } else {
      // Backward compatibility for pre-deliveryMode v1 snapshots already in Orders.
      const legacyFreeDelivery = snapshot.currency === '¥' &&
        snapshot.lines.every(function (line) { return line.sale === false; }) &&
        subtotal >= 8000;
      expectedDeliveryFee = legacyFreeDelivery ? 0 : billableWeightKg * snapshot.deliveryRatePerKg;
    }
    if (Math.abs(subtotal - snapshot.goodsSubtotal) > 0.000001 ||
        Math.abs(totalWeightKg - snapshot.totalWeightKg) > 0.000001 ||
        billableWeightKg !== snapshot.billableWeightKg ||
        Math.abs(expectedDeliveryFee - snapshot.deliveryFee) > 0.000001 ||
        Math.abs(subtotal + expectedDeliveryFee - snapshot.total) > 0.000001) {
      return { success: false, authorized: false, reason: 'order_snapshot_totals_invalid' };
    }

    if (domesticSizeOrder) {
      const packingOption = packingOptionByLabel_(snapshot.packingType);
      const rates = ss.getSheetByName('Delivery Rate');
      if (!packingOption || !rates) {
        return { success: false, authorized: false, reason: 'domestic_rate_source_missing' };
      }
      let verifiedDomesticFee;
      try {
        verifiedDomesticFee = getDomesticPackingFee_(
          rates, snapshot.deliveryRoute.origin, snapshot.deliveryRoute.destination, snapshot.destinationCity,
          packingOption, snapshot.currency
        ).fee;
      } catch (_) {
        return { success: false, authorized: false, reason: 'domestic_rate_revalidation_failed' };
      }
      if (verifiedDomesticFee !== snapshot.baseDeliveryFee) {
        return { success: false, authorized: false, reason: 'domestic_base_delivery_fee_mismatch' };
      }
    }

    function trustedMoney(value) {
      if (typeof value === 'number') return Number.isSafeInteger(value) ? value : NaN;
      const cleaned = String(value == null ? '' : value)
        .replace(/,/g, '')
        .replace(/ks|mmk|¥|ကျပ်|ယန်း/gi, '')
        .trim();
      if (!cleaned) return NaN;
      const number = Number(cleaned);
      return Number.isSafeInteger(number) ? number : NaN;
    }
    const recordedSubtotal = trustedMoney(orderValues[oi['Subtotal']]);
    const recordedDelivery = trustedMoney(orderValues[oi['Delivery Fee']]);
    const recordedTotal = trustedMoney(orderValues[oi['Total']]);
    const paymentAmount = trustedMoney(paymentValues[pi['Amount']]);
    const paymentCurrency = String(paymentDisplay[pi['Currency']] || '').trim();
    if (recordedSubtotal !== snapshot.goodsSubtotal ||
        recordedDelivery !== snapshot.deliveryFee ||
        recordedTotal !== snapshot.total ||
        paymentAmount !== snapshot.total ||
        paymentCurrency !== snapshot.currency) {
      return { success: false, authorized: false, reason: 'sheet_amount_or_currency_mismatch' };
    }

    const customerName = String(orderDisplay[oi['Customer Name']] || '').trim();
    const address = String(orderDisplay[oi['Address']] || '').trim();
    if (!customerName || !address) {
      return { success: false, authorized: false, reason: 'invoice_customer_fields_missing' };
    }
    const phone = oi['Phone Number'] === undefined ? '' : String(orderDisplay[oi['Phone Number']] || '').trim();
    const psid = oi['Messenger PSID'] === undefined ? '' : String(orderDisplay[oi['Messenger PSID']] || '').trim();
    const lastCustomerAtValue = oi['Last Customer At'] === undefined ? '' : orderValues[oi['Last Customer At']];
    const lastCustomerAtDate = lastCustomerAtValue instanceof Date
      ? lastCustomerAtValue
      : new Date(String(lastCustomerAtValue || ''));
    const lastCustomerAt = Number.isFinite(lastCustomerAtDate.getTime())
      ? lastCustomerAtDate.toISOString()
      : '';

    return {
      success: true,
      authorized: true,
      invoice: {
        invoiceNumber: 'INV-' + orderId,
        orderId: orderId,
        paymentId: paymentId,
        paymentStatus: 'Paid',
        verifiedBy: verifiedBy,
        verifiedAt: verifiedAtDate.toISOString(),
        customerName: customerName,
        phone: phone,
        address: address,
        currency: snapshot.currency,
        createdAt: snapshot.capturedAt,
        deliveryFee: snapshot.deliveryFee,
        items: snapshot.lines.map(function (line) {
          return { name: line.productName, quantity: line.quantity, unitPrice: line.unitPrice };
        }),
        psid: /^\d{5,30}$/.test(psid) ? psid : '',
        lastCustomerMessageAt: lastCustomerAt,
        snapshotCapturedAt: snapshot.capturedAt
      }
    };
  } catch (verifyError) {
    return { success: false, authorized: false, reason: 'verification_error' };
  }
}

function handlePaymentCallback_(callback) {
const callbackId = callback.id;
const callbackData = String(callback.data || '');
const message = callback.message;

// 1. Telegram ကို ချက်ချင်း အကြောင်းပြန်ပါ
try {
telegramApi_('answerCallbackQuery', {
callback_query_id: callbackId,
text: 'စစ်ဆေးပြီး လုပ်ဆောင်နေပါတယ်။ ခဏစောင့်ပါ။',
show_alert: false
});
} catch (error) {
Logger.log('Callback acknowledgement failed: ' + error.message);
}

// 2. Group မှလာတာ ဟုတ်မဟုတ် စစ်ပါ
if (!message || !message.chat) {
Logger.log('Callback has no group message.');
return;
}

const props = PropertiesService.getScriptProperties();
const expectedChatId = String(props.getProperty('CHAT_ID') || '');
const actualChatId = String(message.chat.id);

if (!expectedChatId || actualChatId !== expectedChatId) {
Logger.log('Unauthorized Telegram group.');
return;
}

// 2A. Any current member of this exact staff group may confirm/reject.
// Membership is checked live for every button click; admins are not required.
const invokingUserId = String(callback.from && callback.from.id || '').trim();
if (!/^\d+$/.test(invokingUserId) ||
    !isCurrentStaffGroupMember_(expectedChatId, invokingUserId)) {
  Logger.log('Callback user is not a current member of the configured staff group.');
  return;
}

// 3. Validate either the existing payment callback or the new packing callback.
const packingMatch = callbackData.match(/^pack:([A-Za-z0-9_-]{1,80}):(60|80|100|120|140|160|170|LP-LIGHT|LP-PLUS)$/);
const match = callbackData.match(/^pay:([CR]):(.+)$/);

if (!match && !packingMatch) {
  Logger.log('Invalid payment or packing callback data.');
  return;
}

const action = match ? match[1] : '';
const paymentId = match ? match[2] : '';

// 4. တစ်ချိန်တည်းမှာ နှစ်ယောက်နှိပ်တာကို ကာကွယ်ပါ
const lock = LockService.getScriptLock();

if (!lock.tryLock(10000)) {
telegramApi_('sendMessage', {
chat_id: message.chat.id,
text: 'လုပ်ဆောင်နေပါတယ်။ ခဏနေမှ ထပ်ကြည့်ပါ။'
});
return;
}

try {
const ss = SpreadsheetApp.getActiveSpreadsheet();
const orderSheet = ss && ss.getSheetByName('Orders');

if (!orderSheet) throw new Error('Orders sheet is missing.');

if (packingMatch) {
  const packingOption = packingOptionByCode_(packingMatch[2]);
  if (!packingOption) throw new Error('Unknown packing option.');
  handlePackingSelectionLocked_(callback, packingMatch[1], packingOption);
  return;
}

const paymentSheet = ss.getSheetByName('Payments');
if (!paymentSheet) throw new Error('Payments sheet is missing.');

// 5. Column Header များကို ရှာပါ
const paymentHeaders = paymentSheet
  .getRange(1, 1, 1, paymentSheet.getLastColumn())
  .getDisplayValues()[0];

const orderHeaders = orderSheet
  .getRange(1, 1, 1, orderSheet.getLastColumn())
  .getDisplayValues()[0];

const paymentCol = {};
const orderCol = {};

paymentHeaders.forEach((h, i) => {
  paymentCol[String(h).trim()] = i;
});

orderHeaders.forEach((h, i) => {
  orderCol[String(h).trim()] = i;
});

[
  'Payment ID',
  'Order ID',
  'Payment Status',
  'Verified By',
  'Verified At'
].forEach(h => {
  if (paymentCol[h] === undefined) {
    throw new Error('Payments missing header: ' + h);
  }
});

['Order ID', 'Order Status'].forEach(h => {
  if (orderCol[h] === undefined) {
    throw new Error('Orders missing header: ' + h);
  }
});

// 6. Payment ID ကို တစ်ခုတည်းရှိကြောင်း စစ်ပါ
const paymentLastRow = paymentSheet.getLastRow();
const orderLastRow = orderSheet.getLastRow();

if (paymentLastRow < 2 || orderLastRow < 2) {
  throw new Error('No matching payment or order data.');
}

const paymentRows = paymentSheet
  .getRange(
    2, 1,
    paymentLastRow - 1,
    paymentSheet.getLastColumn()
  )
  .getDisplayValues();

const paymentMatches = [];

paymentRows.forEach((row, index) => {
  if (
    String(row[paymentCol['Payment ID']]).trim() === paymentId
  ) {
    paymentMatches.push({
      rowNumber: index + 2,
      row: row
    });
  }
});

if (paymentMatches.length !== 1) {
  throw new Error(
    'Payment ID must match exactly one row. Found: ' +
    paymentMatches.length
  );
}

const paymentMatch = paymentMatches[0];
const paymentRowNumber = paymentMatch.rowNumber;
const paymentRow = paymentMatch.row;

const orderId = String(
  paymentRow[paymentCol['Order ID']] || ''
).trim();

if (!orderId) {
  throw new Error('Payment has no Order ID.');
}

// 7. Payment လက်ရှိ Status စစ်ပါ
const currentStatus = String(
  paymentRow[paymentCol['Payment Status']] || ''
).trim().toUpperCase();

if (
  ![
    'PENDING',
    'PENDING VERIFICATION',
    'AWAITING VERIFICATION'
  ].includes(currentStatus)
) {
  throw new Error(
    'Payment is already processed or not pending. Status: ' +
    currentStatus
  );
}

// 8. Order ID ကို တစ်ခုတည်းရှိကြောင်း စစ်ပါ
const orderRows = orderSheet
  .getRange(
    2, 1,
    orderLastRow - 1,
    orderSheet.getLastColumn()
  )
  .getDisplayValues();

const orderMatches = [];

orderRows.forEach((row, index) => {
  if (
    String(row[orderCol['Order ID']]).trim() === orderId
  ) {
    orderMatches.push(index + 2);
  }
});

if (orderMatches.length !== 1) {
  throw new Error(
    'Order ID must match exactly one row. Found: ' +
    orderMatches.length
  );
}

const orderRowNumber = orderMatches[0];

// 9. Staff အချက်အလက်
const user = callback.from || {};

const staffName = [
  user.first_name || '',
  user.last_name || ''
].join(' ').trim();

const staffIdentity =
  'Telegram: ' +
  (staffName || 'Staff') +
  (user.username ? ' (@' + user.username + ')' : '') +
  ' [ID: ' + (user.id || 'Unknown') + ']';

// 10. CONFIRM သို့မဟုတ် REJECT
if (action === 'C') {
  paymentSheet.getRange(
    paymentRowNumber,
    paymentCol['Payment Status'] + 1
  ).setValue('Paid');

  paymentSheet.getRange(
    paymentRowNumber,
    paymentCol['Verified By'] + 1
  ).setValue(staffIdentity);

  paymentSheet.getRange(
    paymentRowNumber,
    paymentCol['Verified At'] + 1
  ).setValue(new Date());

  orderSheet.getRange(
    orderRowNumber,
    orderCol['Order Status'] + 1
  ).setValue('Confirmed');

} else {
paymentSheet.getRange(
paymentRowNumber,
paymentCol['Payment Status'] + 1
).setValue('Rejected');

paymentSheet.getRange(
paymentRowNumber,
paymentCol['Verified By'] + 1
).clearContent();

paymentSheet.getRange(
paymentRowNumber,
paymentCol['Verified At'] + 1
).clearContent();
}

SpreadsheetApp.flush();

// 10A. AUTO INVOICE: Generate PDF and send after payment confirmation
if (action === 'C') {
try {
const invoiceResult = createInvoiceAfterPayment_(
ss,
paymentSheet,
paymentRowNumber,
paymentRow,
paymentCol,
orderSheet,
orderRowNumber,
orderCol,
staffIdentity
);

if (
invoiceResult &&
invoiceResult.success === true &&
invoiceResult.key &&
invoiceResult.invoiceNumber &&
invoiceResult.orderId
) {
sendInvoiceToMessenger_(
paymentSheet,
paymentRowNumber,
orderSheet,
orderRowNumber,
invoiceResult.invoiceNumber,
invoiceResult.orderId
);

} else {
Logger.log(
'Invoice generation was skipped or did not return valid data. Messenger send skipped.'
);

telegramApi_('sendMessage', {
chat_id: message.chat.id,
text:
'⚠️ PAYMENT CONFIRMED, BUT INVOICE WAS NOT GENERATED\n' +
'Order ID: ' + orderId +
'\nMessenger delivery was skipped. Staff review required.'
});
}

} catch (invoiceError) {
const invoiceErrorMessage = String(
invoiceError && invoiceError.message
? invoiceError.message
: invoiceError
);

Logger.log(
'Invoice generation/send error: ' +
invoiceErrorMessage
);

try {
telegramApi_('sendMessage', {
chat_id: message.chat.id,
text:
'⚠️ PAYMENT CONFIRMED, BUT INVOICE FAILED\n' +
'Order ID: ' + orderId + '\n' +
'Reason: ' +
invoiceErrorMessage.substring(0, 500)
});

} catch (notifyError) {
Logger.log(
'Invoice error notification failed: ' +
String(notifyError.message || notifyError)
);
}
}
}

// 11. Telegram Group Message ကို ပြင်ပါ
const resultText = action === 'C'
? '✅ PAYMENT CONFIRMED\nOrder ID: ' + orderId +
'\nVerified By: ' + staffIdentity
: '❌ PAYMENT REJECTED\nOrder ID: ' + orderId +
'\nAction By: ' + staffIdentity;


const oldText = String(message.text || '');
const newText = oldText + '\n\n' + resultText;

telegramApi_('editMessageText', {
  chat_id: message.chat.id,
  message_id: message.message_id,
  text: newText.substring(0, 4000),
  reply_markup: {
    inline_keyboard: []
  }
});
} catch (error) {
Logger.log('Payment callback failed: ' + error.message);

// Callback ကို အချိန်မီဖြေပြီးသားဖြစ်လို့
// sendMessage နဲ့ Error ကို Group ထဲ အသိပေးပါ
try {
  telegramApi_('sendMessage', {
    chat_id: message.chat.id,
    text: '⚠️ Payment လုပ်ဆောင်မှု မအောင်မြင်ပါ။\n' +
      'အကြောင်းရင်း: ' + error.message.substring(0, 500)
  });
} catch (notifyError) {
  Logger.log('Error notification failed: ' + notifyError.message);
}
} finally {
lock.releaseLock();
}
}
function setTelegramWebhook() {
const props = PropertiesService.getScriptProperties();
const token = props.getProperty('STAFF_BOT_TOKEN');

if (!token) {
throw new Error('STAFF_BOT_TOKEN is missing.');
}

const webAppUrl = ScriptApp.getService().getUrl();

if (!webAppUrl) {
throw new Error(
'Web App deployment URL is missing. Deploy the script first.'
);
}

let secret = props.getProperty('TELEGRAM_WEBHOOK_SECRET');

if (!secret) {
secret = Utilities.getUuid().replace(/-/g, '') +
Utilities.getUuid().replace(/-/g, '');

props.setProperty('TELEGRAM_WEBHOOK_SECRET', secret);
}

const webhookUrl =
webAppUrl + '?key=' + encodeURIComponent(secret);

const response = UrlFetchApp.fetch(
'https://api.telegram.org/bot' + token + '/setWebhook',
{
method: 'post',
contentType: 'application/json',
payload: JSON.stringify({
url: webhookUrl,
allowed_updates: ['callback_query']
}),
muteHttpExceptions: true
}
);

const result = JSON.parse(response.getContentText());

if (!result.ok) {
throw new Error(
'Webhook setup failed: ' + result.description
);
}

Logger.log('Telegram webhook setup successful.');
}


function diagnoseTelegramWebhook() {
  const token = PropertiesService
    .getScriptProperties()
    .getProperty('STAFF_BOT_TOKEN');

  if (!token) {
    throw new Error('STAFF_BOT_TOKEN is missing.');
  }

  const response = UrlFetchApp.fetch(
    'https://api.telegram.org/bot' + token + '/getWebhookInfo'
  );

  const result = JSON.parse(response.getContentText());

  if (!result.ok) {
    throw new Error(result.description);
  }

  const info = result.result;

  Logger.log('Webhook URL exists: ' + !!info.url);
  Logger.log('Pending updates: ' + info.pending_update_count);
  Logger.log('Last error date: ' + (info.last_error_date || 'None'));
  Logger.log('Last error message: ' + (info.last_error_message || 'None'));
  Logger.log('Allowed updates: ' + JSON.stringify(info.allowed_updates || []));
}


function readWebhookError() {
  const error = PropertiesService
    .getScriptProperties()
    .getProperty('LAST_WEBHOOK_ERROR');

  Logger.log(error || 'No webhook error recorded.');
}

function readWebhookHit() {
  const hit = PropertiesService
    .getScriptProperties()
    .getProperty('LAST_WEBHOOK_HIT');

  Logger.log(hit || 'NO WEBHOOK HIT');
}


function checkWebhookUrl() {
  const token = PropertiesService
    .getScriptProperties()
    .getProperty('STAFF_BOT_TOKEN');

  const response = UrlFetchApp.fetch(
    'https://api.telegram.org/bot' + token + '/getWebhookInfo'
  );

  const info = JSON.parse(response.getContentText()).result;

  Logger.log('Webhook URL: ' + info.url);
  Logger.log('Pending: ' + info.pending_update_count);
  Logger.log('Last Error: ' + (info.last_error_message || 'None'));
}

function checkLastWebhookError() {
  const props = PropertiesService.getScriptProperties();
  const error = props.getProperty('LAST_WEBHOOK_ERROR');

  Logger.log(error || 'No saved webhook error.');
}

function checkHandoverDebug() {
  const value = PropertiesService
    .getScriptProperties()
    .getProperty('HANDOVER_DEBUG');

  Logger.log(value || 'No diagnostic data found.');
}

/**
 * Read-only deployment diagnostics. Logs presence flags only; never logs secret values.
 * Run after installing the source and setting Script Properties.
 */
function inspectBackendConfiguration() {
  const props = PropertiesService.getScriptProperties();
  const workerUrl = String(props.getProperty('INVOICE_WORKER_URL') || '').trim();
  const result = {
    checkedAt: new Date().toISOString(),
    webAppUrlConfigured: !!ScriptApp.getService().getUrl(),
    invoiceWorkerUrlConfigured: /^https:\/\/shwe-mya-invoice\.tz94s44kjv\.workers\.dev$/.test(workerUrl),
    appScriptWebhookSecretConfigured: !!props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET'),
    handoverSecretConfigured: !!props.getProperty('HANDOVER_WEBHOOK_SECRET'),
    staffBotTokenConfigured: !!props.getProperty('STAFF_BOT_TOKEN'),
    staffChatIdConfigured: !!props.getProperty('CHAT_ID'),
    telegramWebhookSecretConfigured: !!props.getProperty('TELEGRAM_WEBHOOK_SECRET'),
    staffNotificationTriggerCount: ScriptApp.getProjectTriggers().filter(function (trigger) {
      return trigger.getHandlerFunction() === 'processStaffNotifications';
    }).length
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Sends one fixed, customer-data-free staff notification.
 * This test is deliberately one-shot: SENDING/UNKNOWN states must be checked
 * in the staff group manually and are never automatically retried.
 */
function testStaffTelegramNotification() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Another script operation is running.');

  try {
    const props = PropertiesService.getScriptProperties();
    const prior = String(props.getProperty('STAFF_TELEGRAM_TEST_STATUS') || '').trim().toUpperCase();
    if (prior === 'SENT') {
      return {
        success: true,
        alreadySent: true,
        sentAt: props.getProperty('STAFF_TELEGRAM_TEST_SENT_AT') || null,
        messageId: props.getProperty('STAFF_TELEGRAM_TEST_MESSAGE_ID') || null
      };
    }
    if (prior) {
      throw new Error('A previous Telegram test attempt is unresolved (' + prior + '). Check the staff group before any retry.');
    }
    if (!props.getProperty('STAFF_BOT_TOKEN') || !props.getProperty('CHAT_ID')) {
      throw new Error('STAFF_BOT_TOKEN or CHAT_ID is missing.');
    }

    props.setProperty('STAFF_TELEGRAM_TEST_STATUS', 'SENDING');
    props.setProperty('STAFF_TELEGRAM_TEST_STARTED_AT', new Date().toISOString());
    try {
      const sent = sendStaffTelegram_(
        'SHWE & MYA BACKEND TEST\n\n' +
        'Staff Telegram notification connection check.\n' +
        'No customer, order or payment data is included.'
      );
      const sentAt = new Date().toISOString();
      props.setProperties({
        STAFF_TELEGRAM_TEST_STATUS: 'SENT',
        STAFF_TELEGRAM_TEST_SENT_AT: sentAt,
        STAFF_TELEGRAM_TEST_MESSAGE_ID: String(sent.message_id || '')
      });
      return {
        success: true,
        alreadySent: false,
        sentAt: sentAt,
        messageId: String(sent.message_id || '')
      };
    } catch (error) {
      props.setProperty('STAFF_TELEGRAM_TEST_STATUS', 'UNKNOWN');
      props.setProperty('STAFF_TELEGRAM_TEST_ERROR', String(error.message || error).substring(0, 500));
      throw error;
    }
  } finally {
    lock.releaseLock();
  }
}

