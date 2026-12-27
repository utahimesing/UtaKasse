import { t, tf } from '../i18n/t.js'
/**
 * 還原前的明細檢查（v1.2.0 資安修補）
 *
 * validateBackupPayload 原本只檢查商品、場次等資料表，沒有檢查預購單和交易的內容。
 * 壞掉的備份檔會被寫進資料庫，畫面在顯示時才出錯。這裡補上這一段。
 *
 * 原則：只擋「一定會讓畫面或金額壞掉」的資料；欄位沒有值（undefined／null）一律放行，
 * 避免 v1.0.0 以來的舊備份還原不回來。
 */

const ITEM = {
  text: ['productId', 'productName', 'name', 'kind', 'lineId'],
  number: ['qty', 'unitPrice'],
};

const TABLES = {
  preOrders: {
    text: ['eventId', 'buyerName', 'phoneLast5', 'bankLast5', 'orderId', 'status', 'note', 'transactionId'],
    number: ['totalPrice', 'depositPaid', 'balanceDue', 'cancelledAt'],
    lists: { items: ITEM },
  },
  transactions: {
    text: ['eventId', 'receiptNo', 'date', 'time', 'type', 'preorderId', 'note', 'platform', 'externalOrderId'],
    number: ['createdAt', 'subtotal', 'depositAlreadyPaid'],
    lists: {
      items: ITEM,
      payments: { text: ['methodId', 'methodName'], number: ['amount'] },
      discounts: { text: ['ruleId', 'ruleName'], number: ['amount', 'times'] },
      bonusesTriggered: { text: ['ruleId', 'ruleName', 'bonusText'], number: [] },
    },
  },
};

function fail(label, reason) {
  throw new Error(tf('backupCheck.record', { label, reason }));
}

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 數字，或可以轉成數字的字串（舊資料可能存成字串） */
function isNumberLike(v) {
  if (typeof v === 'number') return Number.isFinite(v);
  return typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));
}

function checkRecord(row, spec, label) {
  for (const key of spec.text) {
    const v = row[key];
    if (v !== null && typeof v === 'object') fail(`${label}.${key}`, t('backupCheck.mustText'));
  }
  for (const key of spec.number) {
    const v = row[key];
    if (v !== undefined && v !== null && !isNumberLike(v)) fail(`${label}.${key}`, t('backupCheck.mustNumber'));
  }
}

function checkList(list, spec, label) {
  if (list === undefined || list === null) return;
  if (!Array.isArray(list)) fail(label, t('backupCheck.mustArray'));
  list.forEach((entry, idx) => {
    const at = `${label}[${idx}]`;
    if (!isPlainObject(entry)) fail(at, t('backupCheck.mustObject'));
    checkRecord(entry, spec, at);
    if (spec === ITEM) checkList(entry.components, ITEM, `${at}.components`); // 套組內容物
  });
}

/** 檢查預購單與交易的明細；有問題就丟出看得懂的錯誤 */
export function assertBackupRecords(data) {
  for (const [table, spec] of Object.entries(TABLES)) {
    (data[table] ?? []).forEach((row, idx) => {
      const label = `${table}[${idx}]`;
      checkRecord(row, spec, label);
      for (const [key, itemSpec] of Object.entries(spec.lists)) {
        checkList(row[key], itemSpec, `${label}.${key}`);
      }
    });
  }
}
