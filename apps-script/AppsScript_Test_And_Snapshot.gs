/**
 * Shwe & Mya production checks and the owner-approved Orders column T setup.
 * No credentials are hard-coded. Secrets are read from Script Properties and
 * are never logged or returned.
 */

function checkShweMyaProductionConfig() {
  const p = PropertiesService.getScriptProperties();
  const names = [
    'INVOICE_WORKER_URL',
    'APPS_SCRIPT_WEBHOOK_SECRET',
    'HANDOVER_WEBHOOK_SECRET',
    'STAFF_BOT_TOKEN',
    'CHAT_ID',
    'META_VERIFY_TOKEN'
  ];
  const status = {};
  names.forEach(function (name) {
    status[name] = Boolean(String(p.getProperty(name) || '').trim());
  });
  Logger.log(JSON.stringify(status));
  return status;
}

/**
 * Adds only Orders!T1 after validating the exact existing A:S schema.
 * Existing order rows and all other columns remain untouched.
 */
function ensureOrderLineSnapshotColumnT() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Orders');
  if (!sheet) throw new Error('Orders sheet is missing.');

  const expected = [
    'Order ID', 'Customer ID', 'Customer Name', 'Telegram/User ID',
    'Products', 'Quantity', 'Subtotal', 'Delivery Fee', 'Total',
    'Address', 'Order Status', 'Created At', 'Notification Sent',
    'Notified At', 'Phone Number', 'Preferred Delivery Date',
    'Preferred Delivery Time', 'Messenger PSID', 'Last Customer At'
  ];
  const headers = sheet.getRange(1, 1, 1, 19).getDisplayValues()[0]
    .map(function (v) { return String(v || '').trim(); });
  for (let i = 0; i < expected.length; i++) {
    if (headers[i] !== expected[i]) {
      throw new Error('Orders schema mismatch at column ' + (i + 1) +
        '. Expected "' + expected[i] + '", found "' + headers[i] + '". No changes made.');
    }
  }

  if (sheet.getMaxColumns() < 20) sheet.insertColumnAfter(sheet.getMaxColumns());
  const headerT = String(sheet.getRange(1, 20).getDisplayValue() || '').trim();
  if (headerT === 'Order Line Snapshot JSON') {
    Logger.log('Orders column T is already configured.');
    return { success: true, alreadyConfigured: true, column: 'T' };
  }
  if (headerT) throw new Error('Orders column T has a different header. No changes made.');

  const valuesT = sheet.getRange(2, 20, Math.max(sheet.getMaxRows() - 1, 1), 1).getDisplayValues();
  if (valuesT.some(function (row) { return String(row[0] || '').trim() !== ''; })) {
    throw new Error('Orders column T contains data under a blank header. No changes made.');
  }

  sheet.getRange(1, 20).setValue('Order Line Snapshot JSON');
  SpreadsheetApp.flush();
  Logger.log('Added Orders column T header. Existing A:S values were not changed.');
  return { success: true, alreadyConfigured: false, column: 'T' };
}

/**
 * Safe fixed-data test: creates TEST-003 PDF in R2 under test-invoices/ only.
 * Does not write to Sheets and does not send a Messenger message.
 */
function testProductionInvoiceWorkerPdf() {
  const p = PropertiesService.getScriptProperties();
  const base = String(p.getProperty('INVOICE_WORKER_URL') || '').trim();
  const secret = String(p.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '').trim();
  if (!base || !secret) throw new Error('Missing INVOICE_WORKER_URL or APPS_SCRIPT_WEBHOOK_SECRET.');
  const url = base.replace(/\/+$/, '') + '/test/pdf';
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: { 'X-API-Key': secret },
    muteHttpExceptions: true
  });
  Logger.log('HTTP ' + response.getResponseCode());
  Logger.log(response.getContentText());
}

/** Read-only check of the Production Page token and pages_messaging permission. */
function testProductionMetaToken() {
  const p = PropertiesService.getScriptProperties();
  const base = String(p.getProperty('INVOICE_WORKER_URL') || '').trim();
  const secret = String(p.getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || '').trim();
  if (!base || !secret) throw new Error('Missing INVOICE_WORKER_URL or APPS_SCRIPT_WEBHOOK_SECRET.');
  const response = UrlFetchApp.fetch(base.replace(/\/+$/, '') + '/meta/token-check', {
    method: 'get',
    headers: { 'X-API-Key': secret },
    muteHttpExceptions: true
  });
  Logger.log('HTTP ' + response.getResponseCode());
  Logger.log(response.getContentText());
}

/**
 * Tests Meta's GET webhook challenge only if META_VERIFY_TOKEN is also present
 * in Script Properties. Otherwise configure/verify it in Meta Developer Dashboard.
 */
function testProductionMetaWebhookVerification() {
  const p = PropertiesService.getScriptProperties();
  const base = String(p.getProperty('INVOICE_WORKER_URL') || '').trim();
  const verifyToken = String(p.getProperty('META_VERIFY_TOKEN') || '').trim();
  if (!base || !verifyToken) {
    Logger.log('SKIPPED: INVOICE_WORKER_URL or META_VERIFY_TOKEN is not configured in Script Properties.');
    return { skipped: true };
  }
  const challenge = 'SM_WEBHOOK_CHECK_' + Date.now();
  const url = base.replace(/\/+$/, '') + '/meta/webhook?hub.mode=subscribe&hub.verify_token=' +
    encodeURIComponent(verifyToken) + '&hub.challenge=' + encodeURIComponent(challenge);
  const response = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
  const body = response.getContentText();
  const matched = response.getResponseCode() === 200 && body === challenge;
  Logger.log('HTTP ' + response.getResponseCode());
  Logger.log('Challenge matched: ' + matched);
  return { httpCode: response.getResponseCode(), challengeMatched: matched };
}

/** Checks that the Telegram bot is an administrator of the configured staff group. */
function testTelegramBotStaffGroupAccess() {
  const props = PropertiesService.getScriptProperties();
  const chatId = String(props.getProperty('CHAT_ID') || '').trim();
  if (!chatId) throw new Error('CHAT_ID is missing.');
  const me = telegramApi_('getMe', {});
  const member = telegramApi_('getChatMember', { chat_id: chatId, user_id: me.id });
  Logger.log('Bot group status: ' + String(member.status || 'unknown'));
  const isAdmin = member.status === 'creator' || member.status === 'administrator';
  Logger.log('Bot is group admin: ' + isAdmin);
  return { botIsAdmin: isAdmin, status: String(member.status || 'unknown') };
}

/**
 * Optional membership test for a known staff member. Set TEST_STAFF_USER_ID
 * to a numeric Telegram user ID in Script Properties; the ID is never logged.
 */
function testTelegramStaffMemberAccess() {
  const props = PropertiesService.getScriptProperties();
  const chatId = String(props.getProperty('CHAT_ID') || '').trim();
  const userId = String(props.getProperty('TEST_STAFF_USER_ID') || '').trim();
  if (!chatId || !/^\d+$/.test(userId)) {
    throw new Error('Set CHAT_ID and numeric TEST_STAFF_USER_ID in Script Properties first.');
  }
  const allowed = isCurrentStaffGroupMember_(chatId, userId);
  Logger.log('Configured test user is a current group member: ' + allowed);
  return { allowed: allowed };
}
