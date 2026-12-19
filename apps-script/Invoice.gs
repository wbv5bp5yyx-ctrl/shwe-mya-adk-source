/**
 * Shwe & Mya trusted invoice integration.
 *
 * The Apps Script callback is the trusted boundary: the Cloudflare Worker
 * accepts only Order ID + Payment ID, then independently asks Apps Script to
 * re-read Orders!T and the matching staff-verified Payments row.
 *
 * Configure Script Properties separately in each deployment:
 *   Production: INVOICE_ENV=PRODUCTION
 *               INVOICE_WORKER_URL=https://shwe-mya-invoice.tz94s44kjv.workers.dev
 *   Test:       INVOICE_ENV=TEST
 *               INVOICE_WORKER_URL=https://shwe-mya-invoice-test.tz94s44kjv.workers.dev
 * Keep APPS_SCRIPT_WEBHOOK_SECRET environment-specific and never hard-code it.
 */

function invoiceWorkerConfig_() {
  const props = PropertiesService.getScriptProperties();
  const environment = String(props.getProperty('INVOICE_ENV') || 'PRODUCTION').trim().toUpperCase();
  const baseUrl = String(props.getProperty('INVOICE_WORKER_URL') || '').trim().replace(/\/+$/, '');
  const apiSecret = String(props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '').trim();
  const approvedUrls = {
    PRODUCTION: 'https://shwe-mya-invoice.tz94s44kjv.workers.dev',
    TEST: 'https://shwe-mya-invoice-test.tz94s44kjv.workers.dev'
  };
  if (!Object.prototype.hasOwnProperty.call(approvedUrls, environment)) {
    throw new Error('INVOICE_ENV must be PRODUCTION or TEST.');
  }
  if (!baseUrl || baseUrl !== approvedUrls[environment]) {
    throw new Error('INVOICE_WORKER_URL does not match the approved Worker for ' + environment + '.');
  }
  if (!apiSecret) throw new Error('APPS_SCRIPT_WEBHOOK_SECRET is missing from Script Properties.');
  return { baseUrl: baseUrl, apiSecret: apiSecret, environment: environment };
}

function invoicePostWorker_(path, body) {
  const config = invoiceWorkerConfig_();
  const response = UrlFetchApp.fetch(config.baseUrl + path, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-API-Key': config.apiSecret },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  const raw = response.getContentText();
  let result;
  try { result = JSON.parse(raw); }
  catch (_) { throw new Error('Invoice Worker returned invalid JSON. HTTP ' + status); }
  if (status < 200 || status >= 300) {
    throw new Error('Invoice Worker request failed. HTTP ' + status + ': ' +
      String(result.detail || result.error || result.reason || raw).substring(0, 700));
  }
  return result;
}

/**
 * Called only after the staff callback has set Payments to Paid and Orders to
 * Confirmed. The Worker independently validates Orders!T and Payments.
 */
function createInvoiceAfterPayment_(
  ss, paymentSheet, paymentRowNumber, paymentRow, paymentCol,
  orderSheet, orderRowNumber, orderCol, staffIdentity
) {
  ['Payment ID', 'Order ID', 'Invoice Status', 'Invoice File Key',
    'Invoice Sent At', 'Invoice Error'].forEach(function (name) {
    if (paymentCol[name] === undefined) throw new Error('Payments missing header: ' + name);
  });

  const rowRange = paymentSheet.getRange(paymentRowNumber, 1, 1, paymentSheet.getLastColumn());
  const row = rowRange.getValues()[0];
  const display = rowRange.getDisplayValues()[0];
  const paymentId = String(display[paymentCol['Payment ID']] || '').trim();
  const orderId = String(display[paymentCol['Order ID']] || '').trim();
  const currentStatus = String(display[paymentCol['Invoice Status']] || '').trim().toUpperCase();
  const existingKey = String(display[paymentCol['Invoice File Key']] || '').trim();

  if (!paymentId || !orderId) throw new Error('Payment ID and staff-assigned Order ID are required.');
  if (existingKey) {
    if (['GENERATED - PENDING MESSENGER', 'SENT', 'DELIVERY UNCERTAIN'].includes(currentStatus)) {
      if (currentStatus === 'DELIVERY UNCERTAIN') {
        return { success: false, status: 'staff_check', orderId: orderId, key: existingKey };
      }
      return { success: true, alreadyExists: true, key: existingKey,
        invoiceNumber: 'INV-' + orderId, orderId: orderId, paymentId: paymentId };
    }
    throw new Error('An invoice file already exists with an unresolved status. Manual review is required; automatic retry is blocked.');
  }
  if (currentStatus && currentStatus !== 'ERROR') {
    throw new Error('Invoice generation is already in progress or has an unresolved status: ' + currentStatus);
  }
  if (currentStatus === 'ERROR') {
    throw new Error('A previous invoice generation failed. Manual review is required before retry.');
  }

  paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Status'] + 1).setValue('Generating');
  paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Error'] + 1).clearContent();
  SpreadsheetApp.flush();

  try {
    const result = invoicePostWorker_('/invoice', { orderId: orderId, paymentId: paymentId });
    if (!result.success || !result.key || result.orderId !== orderId ||
        result.invoiceNumber !== 'INV-' + orderId) {
      throw new Error('Worker did not confirm a trusted invoice PDF for this order.');
    }
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Status'] + 1)
      .setValue('Generated - Pending Messenger');
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice File Key'] + 1)
      .setValue(result.key);
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Sent At'] + 1).clearContent();
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Error'] + 1).clearContent();
    SpreadsheetApp.flush();
    return result;
  } catch (error) {
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Status'] + 1).setValue('Error');
    paymentSheet.getRange(paymentRowNumber, paymentCol['Invoice Error'] + 1)
      .setValue(String(error.message || error).substring(0, 1000));
    SpreadsheetApp.flush();
    throw error;
  }
}

/**
 * The caller supplies only the assigned Order ID and Payment row context.
 * The Worker re-verifies the same snapshot/payment before it sends anything.
 */
function sendInvoiceToMessenger_(
  paymentSheet, paymentRowNumber, orderSheet, orderRowNumber, invoiceNumber, orderId
) {
  const paymentHeaders = paymentSheet.getRange(1, 1, 1, paymentSheet.getLastColumn())
    .getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
  const col = {};
  paymentHeaders.forEach(function (name, index) { col[name] = index; });
  ['Payment ID', 'Order ID', 'Invoice Status', 'Invoice Sent At',
    'Meta Message ID', 'Invoice Error'].forEach(function (name) {
    if (col[name] === undefined) throw new Error('Payments missing header: ' + name);
  });

  const rowRange = paymentSheet.getRange(paymentRowNumber, 1, 1, paymentSheet.getLastColumn());
  const row = rowRange.getDisplayValues()[0];
  const paymentId = String(row[col['Payment ID']] || '').trim();
  const rowOrderId = String(row[col['Order ID']] || '').trim();
  const currentStatus = String(row[col['Invoice Status']] || '').trim().toUpperCase();

  if (!paymentId || !orderId || rowOrderId !== orderId ||
      invoiceNumber !== 'INV-' + orderId) {
    throw new Error('Invoice, payment and order identifiers do not match.');
  }
  if (currentStatus === 'SENT' || String(row[col['Invoice Sent At']] || '').trim()) {
    return { success: true, alreadySent: true, orderId: orderId };
  }
  if (currentStatus === 'DELIVERY UNCERTAIN') {
    throw new Error('Previous Messenger delivery outcome is uncertain. Automatic retry is blocked.');
  }

  paymentSheet.getRange(paymentRowNumber, col['Invoice Status'] + 1).setValue('Sending');
  paymentSheet.getRange(paymentRowNumber, col['Invoice Error'] + 1).clearContent();
  SpreadsheetApp.flush();

  try {
    const result = invoicePostWorker_('/send-invoice', {
      orderId: orderId,
      paymentId: paymentId
    });
    if (!result.success || (result.status !== 'sent' && result.status !== 'already_sent')) {
      throw new Error('Worker did not confirm Messenger invoice delivery.');
    }
    paymentSheet.getRange(paymentRowNumber, col['Invoice Status'] + 1).setValue('Sent');
    paymentSheet.getRange(paymentRowNumber, col['Invoice Sent At'] + 1).setValue(new Date());
    if (result.metaMessageId && col['Meta Message ID'] !== undefined) {
      paymentSheet.getRange(paymentRowNumber, col['Meta Message ID'] + 1).setValue(result.metaMessageId);
    }
    paymentSheet.getRange(paymentRowNumber, col['Invoice Error'] + 1).clearContent();
    SpreadsheetApp.flush();
    return result;
  } catch (error) {
    const message = String(error.message || error).substring(0, 1000);
    const uncertain = /uncertain|unresolved|retry blocked|outcome/i.test(message);
    paymentSheet.getRange(paymentRowNumber, col['Invoice Status'] + 1)
      .setValue(uncertain ? 'Delivery Uncertain' : 'Error');
    paymentSheet.getRange(paymentRowNumber, col['Invoice Error'] + 1).setValue(message);
    SpreadsheetApp.flush();
    throw error;
  }
}
