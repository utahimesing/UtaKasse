import { t, tf } from '../i18n/t.js';
import { createUUID } from '../db.js';
import { hasRequiredFields, parseCleanCsv, pickField } from './csvImport.js';

function toValidInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeName(v) {
  return String(v ?? '').replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * 預購 CSV 解析（逐行驗證 + 不整檔中止）。
 *
 * 會依 order_id（有值）或 buyer_name + phone_last5（無 order_id）合併成單一 preOrder。
 * A/B 判斷：balanceDue === 0 => A；>0 => B。
 */
export function parsePreordersCsvText(text, { productByName, eventId, expectedEventId, expectedEventName }) {
  const { fields, rows, errors } = parseCleanCsv(text);
  const headerErrors = [];
  const rowErrors = [];
  const warnings = [];

  if (rows.length === 0) headerErrors.push(t('import.empty'));

  const missing = hasRequiredFields(fields, [
    ['buyer_name', 'buyerName'],
    ['phone_last5', 'phoneLast5'],
    ['item_name', 'itemName'],
    ['item_qty', 'itemQty'],
    ['unit_price', 'unitPrice'],
    ['paid_amount', 'paidAmount', 'deposit_paid', 'depositPaid'],
  ]);
  missing.forEach((key) => headerErrors.push(tf('import.missing', { key })));
  if (errors.length > 0) {
    headerErrors.push(tf('import.badStructure', { reason: errors[0]?.message ?? t('common.unknownError') }));
  }

  if (headerErrors.length > 0) {
    return { preOrders: [], headerErrors, rowErrors, warnings };
  }

  const hasEventField = fields.some((f) => {
    const fl = String(f).toLowerCase();
    return fl === 'event_id' || fl === 'event_name';
  });
  if (hasEventField) {
    const expectedNameNorm = String(expectedEventName ?? '').trim().toLowerCase();
    const expectedIdNorm = String(expectedEventId ?? '').trim().toLowerCase();
    const mismatch = rows.some((r) => {
      const v = String(pickField(r, ['event_name', 'eventName', 'event_id', 'eventId']) ?? '').trim();
      if (!v) return false;
      const normalized = v.toLowerCase();
      return normalized !== expectedNameNorm && normalized !== expectedIdNorm;
    });
    if (mismatch) {
      headerErrors.push(tf('import.wrongEvent', { expectedEventName }));
      return { preOrders: [], headerErrors, rowErrors, warnings };
    }
  }

  const productMap = productByName ?? new Map();
  const groupMap = new Map(); // orderKey => group

  rows.forEach((r, idx) => {
    const line = idx + 2; // header at line 1

    const buyerName = pickField(r, ['buyer_name', 'buyerName']);
    const phoneLast5 = pickField(r, ['phone_last5', 'phoneLast5']);
    const bankLast5 = pickField(r, ['bank_last5', 'bankLast5']);
    const orderId = pickField(r, ['order_id', 'orderId']);
    const itemName = pickField(r, ['item_name', 'itemName']);

    const itemQty = toValidInt(pickField(r, ['item_qty', 'itemQty']));
    const unitPrice = toValidInt(pickField(r, ['unit_price', 'unitPrice']));

    // paid amount may represent depositPaid (A+B distinction uses balanceDue)
    const paidAmount = toValidInt(pickField(r, ['paid_amount', 'paidAmount', 'deposit_paid', 'depositPaid']));
    const totalPriceField = pickField(r, ['total_price', 'totalPrice']);
    const balanceDueField = pickField(r, ['balance_due', 'balanceDue']);

    if (!buyerName || !phoneLast5 || !itemName || !Number.isFinite(itemQty) || itemQty <= 0) {
      rowErrors.push(tf('import.badRow', { line }));
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      rowErrors.push(tf('import.badUnitPrice', { line }));
      return;
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      rowErrors.push(tf('import.badPaid', { line }));
      return;
    }

    const totalPrice =
      totalPriceField !== undefined && String(totalPriceField).trim() !== ''
        ? toValidInt(totalPriceField)
        : unitPrice * itemQty;

    if (!Number.isFinite(totalPrice) || totalPrice < 0) {
      rowErrors.push(tf('import.badTotal', { line }));
      return;
    }

    const balanceDue =
      balanceDueField !== undefined && String(balanceDueField).trim() !== ''
        ? toValidInt(balanceDueField)
        : totalPrice - paidAmount;

    if (!Number.isFinite(balanceDue)) {
      rowErrors.push(tf('import.badBalance', { line }));
      return;
    }
    if (balanceDue < 0) {
      rowErrors.push(tf('import.negativeBalance', { line }));
      return;
    }

    const prod = productMap.get(normalizeName(itemName)) ?? productMap.get(itemName) ?? null;
    if (!prod) {
      warnings.push(tf('import.noProduct', { line, itemName }));
      return;
    }
    if ((prod.type ?? 'single') === 'bundle') {
      // 預購 CSV 不支援套組選款：只扣套組本身的庫存，內容物要在 App 裡修改預購單補選
      warnings.push(tf('import.isBundle', { line, itemName }));
    }

    const orderKey = orderId ? orderId : `${buyerName}__${phoneLast5}`;
    if (!groupMap.has(orderKey)) {
      groupMap.set(orderKey, {
        id: createUUID(),
        eventId,
        buyerName,
        phoneLast5,
        bankLast5: bankLast5 || null,
        orderId: orderId || null,
        items: [],
        totalPrice: 0,
        depositPaid: 0,
        balanceDue: 0,
        status: 'pending',
        collectedAt: null,
        transactionId: null,
        note: r.note ?? '',
      });
    }

    const group = groupMap.get(orderKey);

    group.items.push({
      productId: prod.id,
      productName: itemName,
      qty: itemQty,
      unitPrice,
    });
    group.totalPrice += totalPrice;
    group.depositPaid += paidAmount;
    group.balanceDue += balanceDue;
  });

  const preOrders = [...groupMap.values()].filter((g) => (g.items ?? []).length > 0);
  return { preOrders, headerErrors, rowErrors, warnings };
}

