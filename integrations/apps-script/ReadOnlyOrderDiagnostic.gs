/**
 * Shwe & Mya — read-only Production Orders diagnostic.
 *
 * Add this as a NEW Apps Script file: ReadOnlyOrderDiagnostic.gs
 * Then add the two-line dispatch shown in the companion README to the TOP
 * of the existing doPost(e), before LAST_WEBHOOK_HIT is written.
 *
 * This handler performs SpreadsheetApp reads only. It never writes to Sheets,
 * Properties, Drive, Telegram, Messenger, or any other service.
 */

function maybeHandleReadOnlyOrderDiagnostic_(e) {
  const raw = e && e.postData && e.postData.contents;
  if (!raw) return null;

  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    return null;
  }

  if (!data || data.event !== 'read_only_order_diagnostic') return null;

  function respond(payload, status) {
    // Apps Script ContentService does not support setting arbitrary HTTP status
    // codes; callers must inspect success and the response body.
    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    const secret = String(
      PropertiesService.getScriptProperties()
        .getProperty('APPS_SCRIPT_WEBHOOK_SECRET') || ''
    );
    if (!secret) {
      return respond({
        success: false,
        event: 'read_only_order_diagnostic',
        reason: 'diagnostic_secret_not_configured'
      });
    }

    const timestamp = Number(data.timestamp);
    const now = Date.now();
    if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 120000) {
      return respond({
        success: false,
        event: 'read_only_order_diagnostic',
        reason: 'stale_or_invalid_timestamp'
      });
    }

    const psid = String(data.psid || '').trim();
    const phone = normalizeDiagnosticPhone_(data.phone || '');
    const sku = String(data.sku || '').trim().toUpperCase();
    const quantity = Number(data.quantity);
    const deliveryDate = String(data.deliveryDate || '').trim();

    if (!/^\d{5,30}$/.test(psid)) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'invalid_psid' });
    }
    if (!/^SM-\d{3}$/.test(sku)) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'invalid_sku' });
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'invalid_quantity' });
    }
    if (phone && !/^\d{7,18}$/.test(phone)) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'invalid_phone' });
    }
    if (deliveryDate.length > 40 || /[\r\n]/.test(deliveryDate)) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'invalid_delivery_date' });
    }

    const canonical = readOnlyDiagnosticCanonical_(
      timestamp, psid, phone, sku, quantity, deliveryDate
    );
    const expectedSignature = readOnlyDiagnosticHmacHex_(canonical, secret);
    const suppliedSignature = String(data.signature || '').trim().toLowerCase();
    if (!constantTimeDiagnosticEqual_(expectedSignature, suppliedSignature)) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'signature_invalid' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      return respond({ success: false, event: 'read_only_order_diagnostic', reason: 'production_spreadsheet_unavailable' });
    }

    const sheet = ss.getSheetByName('Orders');
    if (!sheet) {
      return respond({
        success: true,
        event: 'read_only_order_diagnostic',
        headerCheck: { matches: false, reason: 'orders_sheet_missing' },
        psidCheck: { formatValid: true, valueReturned: false },
        orderSearch: { performed: false, reason: 'orders_sheet_missing' }
      });
    }

    const expectedHeaders = [
      'Order ID',
      'Customer ID',
      'Customer Name',
      'Telegram/User ID',
      'Products',
      'Quantity',
      'Subtotal',
      'Delivery Fee',
      'Total',
      'Address',
      'Order Status',
      'Created At',
      'Notification Sent',
      'Notified At',
      'Phone Number',
      'Preferred Delivery Date',
      'Preferred Delivery Time',
      'Messenger PSID',
      'Last Customer At',
      'Order Line Snapshot JSON'
    ];

    // Read exactly A1:T1. No header writes or automatic schema repair.
    const actualHeaders = sheet.getRange(1, 1, 1, 20)
      .getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });

    const mismatches = [];
    for (let i = 0; i < expectedHeaders.length; i++) {
      if (actualHeaders[i] !== expectedHeaders[i]) {
        mismatches.push({
          column: String.fromCharCode(65 + i),
          expected: expectedHeaders[i],
          actual: actualHeaders[i]
        });
      }
    }

    const duplicateHeaders = {};
    actualHeaders.forEach(function (header, index) {
      if (!header) return;
      if (!duplicateHeaders[header]) duplicateHeaders[header] = [];
      duplicateHeaders[header].push(index + 1);
    });
    Object.keys(duplicateHeaders).forEach(function (header) {
      if (duplicateHeaders[header].length > 1) {
        mismatches.push({
          duplicate: header,
          columns: duplicateHeaders[header].map(function (n) {
            return String.fromCharCode(64 + n);
          })
        });
      }
    });

    const headerMatches = mismatches.length === 0;
    if (!headerMatches) {
      return respond({
        success: true,
        event: 'read_only_order_diagnostic',
        headerCheck: {
          matches: false,
          checkedRange: 'Orders!A1:T1',
          mismatches: mismatches
        },
        psidCheck: {
          formatValid: true,
          valueReturned: false,
          sourceRequired: "event.tags.message['messenger:senderId']"
        },
        orderSearch: {
          performed: false,
          reason: 'header_schema_mismatch'
        }
      });
    }

    const lastRow = sheet.getLastRow();
    const matchingRows = [];
    const manualReviewRows = [];
    let rowsWithThisPsid = 0;

    if (lastRow >= 2) {
      // Read-only bulk read. No setValue/append/clear/insert/delete calls.
      const rows = sheet.getRange(2, 1, lastRow - 1, 20).getDisplayValues();

      rows.forEach(function (row, index) {
        const rowPsid = String(row[17] || '').trim();
        if (rowPsid !== psid) return;
        rowsWithThisPsid++;

        if (phone && normalizeDiagnosticPhone_(row[14] || '') !== phone) return;
        if (deliveryDate &&
            normalizeDiagnosticDate_(row[15] || '') !== normalizeDiagnosticDate_(deliveryDate)) return;

        const snapshotText = String(row[19] || '').trim();
        if (!snapshotText) {
          manualReviewRows.push(index + 2);
          return;
        }

        let snapshot;
        try {
          snapshot = JSON.parse(snapshotText);
        } catch (_) {
          manualReviewRows.push(index + 2);
          return;
        }

        if (!Array.isArray(snapshot)) {
          manualReviewRows.push(index + 2);
          return;
        }

        const lineMatches = snapshot.some(function (line) {
          return line &&
            String(line.sku || '').trim().toUpperCase() === sku &&
            Number(line.quantity) === quantity;
        });

        if (!lineMatches) return;

        matchingRows.push({
          rowNumber: index + 2,
          orderId: String(row[0] || '').trim(),
          status: String(row[10] || '').trim(),
          products: String(row[4] || '').trim(),
          quantity: String(row[5] || '').trim(),
          total: String(row[8] || '').trim(),
          createdAt: String(row[11] || '').trim(),
          preferredDeliveryDate: String(row[15] || '').trim(),
          preferredDeliveryTime: String(row[16] || '').trim()
        });
      });
    }

    return respond({
      success: true,
      event: 'read_only_order_diagnostic',
      headerCheck: {
        matches: true,
        checkedRange: 'Orders!A1:T1',
        checkedColumnCount: 20
      },
      psidCheck: {
        formatValid: true,
        valueReturned: false,
        rowsWithThisPsid: rowsWithThisPsid
      },
      orderSearch: {
        performed: true,
        matchCount: matchingRows.length,
        matches: matchingRows,
        manualReviewRowNumbers: manualReviewRows
      },
      readOnly: true
    });
  } catch (error) {
    return respond({
      success: false,
      event: 'read_only_order_diagnostic',
      reason: 'diagnostic_read_failed'
    });
  }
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

function readOnlyDiagnosticHmacHex_(message, secret) {
  const bytes = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (value) {
    const unsigned = (value + 256) % 256;
    return ('0' + unsigned.toString(16)).slice(-2);
  }).join('');
}

function constantTimeDiagnosticEqual_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function normalizeDiagnosticPhone_(value) {
  return String(value || '').replace(/\D/g, '');
}

function normalizeDiagnosticDate_(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!match) return text.toLowerCase();
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day) return text.toLowerCase();
  return [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0')
  ].join('-');
}
