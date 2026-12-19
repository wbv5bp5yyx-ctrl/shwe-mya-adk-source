/**
 * Shwe & Mya Auto Invoice integration helper.
 * Add this as a NEW Apps Script file named Invoice.gs.
 *
 * This helper generates the PDF through the existing Cloudflare Worker
 * and stores its R2 object key in Payments. It does not send Messenger yet:
 * the current deployed Worker /invoice endpoint only generates and stores PDFs.
 */

const INVOICE_WORKER_URL_ = 'https://shwe-mya-invoice-test.tz94s44kjv.workers.dev';

function createInvoiceAfterPayment_(
  ss, paymentSheet, paymentRowNumber, paymentRow, paymentCol,
  orderSheet, orderRowNumber, orderCol, staffIdentity
) {
  const statusCol = paymentCol['Invoice Status'];
  const keyCol = paymentCol['Invoice File Key'];
  const sentAtCol = paymentCol['Invoice Sent At'];
  const errorCol = paymentCol['Invoice Error'];

  ['Invoice Status', 'Invoice File Key', 'Invoice Sent At', 'Invoice Error']
    .forEach(function (name) {
      if (paymentCol[name] === undefined) {
        throw new Error('Payments missing header: ' + name);
      }
    });

  // Re-read the row after the payment callback updates Paid / Verified fields.
  const currentPaymentRow = paymentSheet
    .getRange(paymentRowNumber, 1, 1, paymentSheet.getLastColumn())
    .getValues()[0];
  const currentPaymentDisplay = paymentSheet
    .getRange(paymentRowNumber, 1, 1, paymentSheet.getLastColumn())
    .getDisplayValues()[0];
  const existingStatus = String(currentPaymentRow[statusCol] || '').trim().toUpperCase();
  const existingKey = String(currentPaymentRow[keyCol] || '').trim();

  // Never start a second generation for an invoice already generated or in progress.
  if (
    existingKey ||
    ['GENERATING', 'GENERATED', 'GENERATED - PENDING MESSENGER',
      'SENT', 'DELIVERED'].indexOf(existingStatus) !== -1
  ) {
    Logger.log('Invoice skipped because it already exists or is in progress: ' +
      paymentRow[paymentCol['Order ID']]);
    return;
  }

  const orderHeaders = orderSheet
    .getRange(1, 1, 1, orderSheet.getLastColumn())
    .getDisplayValues()[0];
  const orderValues = orderSheet
    .getRange(orderRowNumber, 1, 1, orderSheet.getLastColumn())
    .getValues()[0];
  const orderDisplay = orderSheet
    .getRange(orderRowNumber, 1, 1, orderSheet.getLastColumn())
    .getDisplayValues()[0];

  const orderMap = {};
  orderHeaders.forEach(function (h, i) {
    orderMap[String(h).trim()] = i;
  });

  const requiredOrderHeaders = [
    'Order ID', 'Customer Name', 'Products', 'Quantity',
    'Subtotal', 'Delivery Fee', 'Total', 'Address'
  ];
  requiredOrderHeaders.forEach(function (h) {
    if (orderMap[h] === undefined) throw new Error('Orders missing header: ' + h);
  });

  const paymentCurrency = String(
    currentPaymentDisplay[paymentCol['Currency']] || ''
  ).trim();

  const currency = normalizeInvoiceCurrency_(paymentCurrency);
  if (!currency) throw new Error('Payment Currency must be Ks or ¥.');

  const productsText = String(orderDisplay[orderMap['Products']] || '').trim();
  const quantitiesText = String(orderDisplay[orderMap['Quantity']] || '').trim();
  const productNames = productsText.split(',').map(function (x) { return x.trim(); });
  const quantities = quantitiesText.split(',').map(function (x) {
    return Number(String(x).replace(/,/g, '').trim());
  });

  if (!productsText || !quantitiesText || productNames.length !== quantities.length) {
    throw new Error('Products and Quantity must be comma-separated lists with matching item counts.');
  }
  if (productNames.some(function (x) { return !x; })) {
    throw new Error('Products contains an empty product name.');
  }
  if (quantities.some(function (x) { return !Number.isSafeInteger(x) || x < 1; })) {
    throw new Error('Every Quantity must be a positive whole number.');
  }

  const catalog = findInvoiceProductCatalog_(ss);
  const items = productNames.map(function (name, index) {
    const product = catalog[normalizeInvoiceText_(name)];
    if (!product) throw new Error('Product not found in Product Catalog: ' + name);
    if (normalizeInvoiceCurrency_(product.currency) !== currency) {
      throw new Error('Currency mismatch for product: ' + name);
    }
    return {
      name: product.name,
      quantity: quantities[index],
      unitPrice: product.retailPrice
    };
  });

  const calculatedSubtotal = items.reduce(function (sum, item) {
    return sum + item.quantity * item.unitPrice;
  }, 0);
  const recordedSubtotal = parseInvoiceAmount_(orderDisplay[orderMap['Subtotal']]);
  if (calculatedSubtotal !== recordedSubtotal) {
    throw new Error(
      'Product Catalog total (' + calculatedSubtotal +
      ') does not match the order Subtotal (' + recordedSubtotal +
      '). Invoice stopped to prevent an incorrect bill.'
    );
  }

  const deliveryFeeText = String(orderDisplay[orderMap['Delivery Fee']] || '').trim();
  if (!deliveryFeeText) throw new Error('Orders Delivery Fee is blank. Enter 0 explicitly if delivery is free.');
  const deliveryFee = parseInvoiceAmount_(deliveryFeeText);
  const customerName = String(orderDisplay[orderMap['Customer Name']] || '').trim();
  const address = String(orderDisplay[orderMap['Address']] || '').trim();
  if (!customerName || !address) throw new Error('Customer Name and Address are required for the invoice.');
  const recordedTotal = parseInvoiceAmount_(orderDisplay[orderMap['Total']]);
  if (recordedTotal !== calculatedSubtotal + deliveryFee) {
    throw new Error('Orders Total does not equal Subtotal + Delivery Fee. Invoice stopped.');
  }
  const paymentAmount = parseInvoiceAmount_(currentPaymentDisplay[paymentCol['Amount']]);
  if (paymentAmount !== recordedTotal) {
    throw new Error('Payment Amount does not match Orders Total. Invoice stopped.');
  }
  const phone = orderMap['Phone Number'] === undefined
    ? ''
    : String(orderDisplay[orderMap['Phone Number']] || '').trim();

  const createdAtIndex = orderMap['Created At'];
  const createdAtValue = createdAtIndex === undefined
    ? new Date()
    : orderValues[createdAtIndex];
  const createdAt = createdAtValue instanceof Date
    ? Utilities.formatDate(createdAtValue, 'Asia/Yangon', 'yyyy-MM-dd HH:mm')
    : String(createdAtValue || '');

  const orderId = String(orderDisplay[orderMap['Order ID']] || '').trim();
  const invoiceNumber = 'INV-' + orderId;

  const payload = {
    invoiceNumber: invoiceNumber,
    orderId: orderId,
    paymentStatus: 'PAID',
    verifiedBy: String(currentPaymentDisplay[paymentCol['Verified By']] || staffIdentity || '').trim(),
    verifiedAt: (currentPaymentRow[paymentCol['Verified At']] instanceof Date)
      ? currentPaymentRow[paymentCol['Verified At']].toISOString()
      : String(currentPaymentRow[paymentCol['Verified At']] || new Date().toISOString()),
    customerName: customerName,
    phone: phone,
    address: address,
    currency: currency,
    createdAt: createdAt,
    deliveryFee: deliveryFee,
    items: items
  };

  const props = PropertiesService.getScriptProperties();
  const apiSecret = props.getProperty('APPS_SCRIPT_WEBHOOK_SECRET');
  if (!apiSecret) {
    throw new Error('Script Property APPS_SCRIPT_WEBHOOK_SECRET is missing.');
  }

  paymentSheet.getRange(paymentRowNumber, statusCol + 1).setValue('Generating');
  paymentSheet.getRange(paymentRowNumber, errorCol + 1).clearContent();
  SpreadsheetApp.flush();

  try {
    const response = UrlFetchApp.fetch(INVOICE_WORKER_URL_ + '/invoice', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-API-Key': apiSecret },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const httpCode = response.getResponseCode();
    const responseText = response.getContentText();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch (parseError) {
      throw new Error('Worker returned invalid JSON. HTTP ' + httpCode);
    }

    if (httpCode < 200 || httpCode >= 300 || !result.success || !result.key) {
      throw new Error(
        'Worker invoice request failed. HTTP ' + httpCode + ': ' +
        String(result.detail || result.error || responseText).substring(0, 700)
      );
    }

    paymentSheet.getRange(paymentRowNumber, statusCol + 1)
      .setValue('Generated - Pending Messenger');
    paymentSheet.getRange(paymentRowNumber, keyCol + 1).setValue(result.key);
    paymentSheet.getRange(paymentRowNumber, sentAtCol + 1).clearContent();
    paymentSheet.getRange(paymentRowNumber, errorCol + 1).clearContent();
    SpreadsheetApp.flush();

    Logger.log('Invoice PDF generated and stored in R2: ' + result.key);
    return result;
  } catch (error) {
    paymentSheet.getRange(paymentRowNumber, statusCol + 1).setValue('Error');
    paymentSheet.getRange(paymentRowNumber, errorCol + 1)
      .setValue(String(error.message || error).substring(0, 1000));
    SpreadsheetApp.flush();
    Logger.log('Invoice generation failed: ' + error.message);
    throw error;
  }
}

function findInvoiceProductCatalog_(ss) {
  const sheets = ss.getSheets();
  for (let s = 0; s < sheets.length; s++) {
    const sheet = sheets[s];
    const lastCol = sheet.getLastColumn();
    if (lastCol < 1 || sheet.getLastRow() < 2) continue;

    const headers = sheet.getRange(1, 1, 1, lastCol)
      .getDisplayValues()[0].map(function (h) { return String(h).trim(); });

    const nameIndex = headers.indexOf('ပစ္စည်းအမည်');
    const retailIndex = headers.indexOf('လက်လီဈေး');
    const currencyIndex = headers.indexOf('Currency');

    if (nameIndex === -1 || retailIndex === -1 || currencyIndex === -1) continue;

    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol)
      .getDisplayValues();
    const catalog = {};

    rows.forEach(function (row) {
      const name = String(row[nameIndex] || '').trim();
      if (!name) return;
      const price = parseInvoiceAmount_(row[retailIndex]);
      const currency = String(row[currencyIndex] || '').trim();
      if (!Number.isSafeInteger(price) || price < 0 || !currency) {
        throw new Error('Invalid retail price or currency in Product Catalog: ' + name);
      }
      const key = normalizeInvoiceText_(name);
      if (catalog[key]) throw new Error('Duplicate product name in Product Catalog: ' + name);
      catalog[key] = { name: name, retailPrice: price, currency: currency };
    });

    return catalog;
  }
  throw new Error(
    'Could not find Product Catalog headers: ပစ္စည်းအမည်, လက်လီဈေး, Currency.'
  );
}

function normalizeInvoiceText_(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeInvoiceCurrency_(value) {
  const text = String(value || '').trim().toLowerCase();
  if (text === 'ks' || text === 'mmk' || text === 'ကျပ်') return 'Ks';
  if (text === '¥' || text === 'jpy' || text === 'yen' || text === 'ယန်း') return '¥';
  return '';
}

function parseInvoiceAmount_(value) {
  const cleaned = String(value == null ? '' : value)
    .replace(/,/g, '')
    .replace(/ks|mmk|¥|ကျပ်|ယန်း/gi, '')
    .trim();
  if (!cleaned) throw new Error('Amount is blank. Enter 0 explicitly when the amount is zero.');
  const number = Number(cleaned);
  if (!Number.isSafeInteger(number)) {
    throw new Error('Invalid whole-number amount: ' + value);
  }
  return number;
}