import { t, tf } from './i18n/t.js';
import Dexie from 'dexie';
import {
  CURRENT_BACKUP_VERSION,
  SUPPORTED_BACKUP_VERSIONS,
  migrateBackupPayload,
  migrateBonusRuleV3toV4,
} from './lib/migrations.js';
import { ONLINE_EVENT_ID, makeOnlineEvent } from './lib/events.js';
import { withRegion } from './lib/region.js';
import { assertBackupRecords } from './lib/backupRecordChecks.js';
import { buildReservations, findShortages, makeStockShortError, preorderKey, splitNewPreorders } from './lib/inventory.js';
import { isVoided, txStockToReturn, txStockUsage, normalizeVoidReason } from './lib/voidTx.js';

/**
 * Dexie database (IndexedDB)
 * All app features are offline-first; everything writes/reads from here.
 */
const db = new Dexie('UtakasseDB');

// Version 1: legacy schema (kept only to allow Dexie upgrade)
db.version(1).stores({
  products: '++id, name, price, category, color, isNew, archived',
  categories: '++id, name',
  preorders: '++id, order_id, buyer_name, phone_last5, pickup_status',
  transactions: '++id, date, timestamp, type',
  events: '++id, dateName',
});

// Version 2:姬帳 schema (handoff v1.0)
db.version(2).stores({
  events: 'id, status, date, createdAt',
  categories: 'id, sortOrder',
  products: 'id, archived, *categoryIds, isNew, stock',
  bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
  paymentMethods: 'id, enabled, isDefault, sortOrder',
  preOrders: 'id, eventId, status, phoneLast5, bankLast5',
  transactions: 'id, eventId, date, type, createdAt, preorderId',
});

// Version 3 (App v1.0.0): add events.name index (report export filename)
db.version(3).stores({
  events: 'id, name, status, date, createdAt',
  categories: 'id, sortOrder',
  products: 'id, archived, *categoryIds, isNew, stock',
  bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
  paymentMethods: 'id, enabled, isDefault, sortOrder',
  preOrders: 'id, eventId, status, phoneLast5, bankLast5',
  transactions: 'id, eventId, date, type, createdAt, preorderId',
});

// Version 4: add products.sortOrder index
db.version(4).stores({
  events: 'id, name, status, date, createdAt',
  categories: 'id, sortOrder',
  products: 'id, archived, *categoryIds, isNew, stock, sortOrder',
  bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
  paymentMethods: 'id, enabled, isDefault, sortOrder',
  preOrders: 'id, eventId, status, phoneLast5, bankLast5',
  transactions: 'id, eventId, date, type, createdAt, preorderId',
});

// Version 5 (App v1.1.0): 活動系統改版。
// 索引不變（products.type / bundleSlots、bonusRules.slots 不建索引，讀取時用 type ?? 'single'）。
// upgrade：舊的合購特典 'product' → 'combo' + rewardType 'gift'（行為完全不變：只提醒）。
db.version(5)
  .stores({
    events: 'id, name, status, date, createdAt',
    categories: 'id, sortOrder',
    products: 'id, archived, *categoryIds, isNew, stock, sortOrder',
    bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
    paymentMethods: 'id, enabled, isDefault, sortOrder',
    preOrders: 'id, eventId, status, phoneLast5, bankLast5',
    transactions: 'id, eventId, date, type, createdAt, preorderId',
  })
  .upgrade(async (tx) => {
    await tx.table('bonusRules').toCollection().modify((rule) => {
      const migrated = migrateBonusRuleV3toV4(rule);
      Object.assign(rule, migrated);
    });
  });

// Version 6 (App v1.2.0): 庫存連動。索引不變。
// upgrade：加入固定的「電商銷售」場次。preOrders.status 多一種 'cancelled'，舊資料不用改。
db.version(6)
  .stores({
    events: 'id, name, status, date, createdAt',
    categories: 'id, sortOrder',
    products: 'id, archived, *categoryIds, isNew, stock, sortOrder',
    bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
    paymentMethods: 'id, enabled, isDefault, sortOrder',
    preOrders: 'id, eventId, status, phoneLast5, bankLast5',
    transactions: 'id, eventId, date, type, createdAt, preorderId',
  })
  .upgrade(async (tx) => {
    const events = tx.table('events');
    if (!(await events.get(ONLINE_EVENT_ID))) await events.add(makeOnlineEvent());
  });

// Version 7 (App v2.0.0): 每個場次有自己的幣別和時區。索引不變。
// upgrade：舊場次補上 currency: 'TWD'、timeZone: 'Asia/Taipei'（跟以前的行為完全一樣）。
db.version(7)
  .stores({
    events: 'id, name, status, date, createdAt',
    categories: 'id, sortOrder',
    products: 'id, archived, *categoryIds, isNew, stock, sortOrder',
    bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
    paymentMethods: 'id, enabled, isDefault, sortOrder',
    preOrders: 'id, eventId, status, phoneLast5, bankLast5',
    transactions: 'id, eventId, date, type, createdAt, preorderId',
  })
  .upgrade(async (tx) => {
    await tx.table('events').toCollection().modify((event) => {
      Object.assign(event, withRegion(event));
    });
  });

export function createUUID() {
  // Browser-native UUID; falls back to random string for older runtimes.
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

export function normalizeStockInput(v) {
  // Admin form: empty => unlimited (null)
  if (v === '' || v === null || typeof v === 'undefined') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function ensureString(v, label, { max = 500, allowEmpty = false } = {}) {
  if (typeof v !== 'string') throw new Error(tf('backupCheck.string', { label }));
  if (!allowEmpty && v.trim() === '') throw new Error(tf('backupCheck.empty', { label }));
  if (v.length > max) throw new Error(tf('backupCheck.tooLong', { label }));
}

function ensureNumber(v, label) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(tf('backupCheck.number', { label }));
  }
}

function ensureBoolean(v, label) {
  if (typeof v !== 'boolean') throw new Error(tf('backupCheck.boolean', { label }));
}

function ensureArray(v, label) {
  if (!Array.isArray(v)) throw new Error(tf('backupCheck.array', { label }));
}

function validateTableRows(rows, tableName) {
  ensureArray(rows, tableName);
  const MAX_ROWS = 20000;
  if (rows.length > MAX_ROWS) {
    throw new Error(tf('backupCheck.tooMany', { tableName, MAX_ROWS }));
  }

  rows.forEach((row, idx) => {
    if (!isPlainObject(row)) throw new Error(tf('backupCheck.rowObject', { tableName, idx }));
    if (typeof row.id !== 'string' || row.id.trim() === '') {
      throw new Error(tf('backupCheck.rowId', { tableName, idx }));
    }
  });
}

/** 驗證「欄位」陣列（套組 bundleSlots 用 pickQty；合購 slots 用 qty） */
function validateSlots(slots, label, qtyKey) {
  ensureArray(slots, label);
  slots.forEach((slot, idx) => {
    if (!isPlainObject(slot)) throw new Error(tf('backupCheck.slotObject', { label, idx }));
    ensureNumber(slot[qtyKey], `${label}[${idx}].${qtyKey}`);
    if (slot[qtyKey] < 1) throw new Error(tf('backupCheck.slotQty', { label, idx, qtyKey }));
    ensureArray(slot.poolProductIds, `${label}[${idx}].poolProductIds`);
  });
}

export function validateBackupPayload(data) {
  if (!isPlainObject(data)) throw new Error(t('backupCheck.root'));

  const allowedTopLevelKeys = new Set([
    'version',
    'exportedAt',
    'events',
    'categories',
    'products',
    'bonusRules',
    'paymentMethods',
    'preOrders',
    'transactions',
  ]);

  Object.keys(data).forEach((key) => {
    if (!allowedTopLevelKeys.has(key)) {
      throw new Error(tf('backupCheck.unknownKey', { key }));
    }
  });

  ensureNumber(data.version, 'version');
  if (!SUPPORTED_BACKUP_VERSIONS.includes(data.version)) {
    throw new Error(tf('backupCheck.version', { version: data.version, join: SUPPORTED_BACKUP_VERSIONS.join('／') }));
  }
  ensureString(data.exportedAt, 'exportedAt', { max: 64 });
  if (Number.isNaN(Date.parse(data.exportedAt))) {
    throw new Error(t('backupCheck.exportedAt'));
  }

  validateTableRows(data.events ?? [], 'events');
  validateTableRows(data.categories ?? [], 'categories');
  validateTableRows(data.products ?? [], 'products');
  validateTableRows(data.bonusRules ?? [], 'bonusRules');
  validateTableRows(data.paymentMethods ?? [], 'paymentMethods');
  validateTableRows(data.preOrders ?? [], 'preOrders');
  validateTableRows(data.transactions ?? [], 'transactions');

  // Core field checks for highest-impact records.
  (data.events ?? []).forEach((event, idx) => {
    ensureString(event.name, `events[${idx}].name`, { max: 120 });
    ensureString(event.date, `events[${idx}].date`, { max: 32 });
    ensureString(event.status, `events[${idx}].status`, { max: 32 });
    ensureNumber(event.createdAt, `events[${idx}].createdAt`);
    // v2.0.0（選填）：不認得的值不會擋，讀取時當成台幣、台北（見 region.js）
    if (event.currency != null) ensureString(event.currency, `events[${idx}].currency`, { max: 8 });
    if (event.timeZone != null) ensureString(event.timeZone, `events[${idx}].timeZone`, { max: 64 });
    // v1.1.2 零用金（選填）：{ 'YYYY-MM-DD': 金額 }
    if (typeof event.cashFloats !== 'undefined') {
      if (!isPlainObject(event.cashFloats)) throw new Error(tf('backupCheck.floatsObject', { idx }));
      Object.entries(event.cashFloats).forEach(([k, v]) => {
        ensureNumber(v, `events[${idx}].cashFloats.${k}`);
        if (v < 0) throw new Error(tf('backupCheck.floatNegative', { idx, k }));
      });
    }
  });

  (data.categories ?? []).forEach((category, idx) => {
    ensureString(category.name, `categories[${idx}].name`, { max: 80 });
    ensureNumber(category.sortOrder, `categories[${idx}].sortOrder`);
  });

  (data.products ?? []).forEach((product, idx) => {
    ensureString(product.name, `products[${idx}].name`, { max: 120 });
    ensureNumber(product.price, `products[${idx}].price`);
    if (product.stock !== null && typeof product.stock !== 'undefined') {
      ensureNumber(product.stock, `products[${idx}].stock`);
    }
    ensureBoolean(product.archived, `products[${idx}].archived`);
    ensureBoolean(product.isNew, `products[${idx}].isNew`);
    if (typeof product.categoryIds !== 'undefined') {
      ensureArray(product.categoryIds, `products[${idx}].categoryIds`);
    }
    // v5：type 只能是 single／bundle；bundle 必須有 bundleSlots
    if (typeof product.type !== 'undefined' && product.type !== 'single' && product.type !== 'bundle') {
      throw new Error(tf('backupCheck.productType', { idx }));
    }
    if (product.type === 'bundle') {
      validateSlots(product.bundleSlots, `products[${idx}].bundleSlots`, 'pickQty');
    }
  });

  (data.bonusRules ?? []).forEach((rule, idx) => {
    // 舊備份（v3／v4）允許 'product'，還原時會由 migrateBackupPayload 轉成 combo
    if (rule.triggerType === 'combo') {
      validateSlots(rule.slots, `bonusRules[${idx}].slots`, 'qty');
      if (rule.rewardType === 'price') {
        ensureNumber(rule.comboPrice, `bonusRules[${idx}].comboPrice`);
        if (rule.comboPrice < 0) throw new Error(tf('backupCheck.comboPrice', { idx }));
      }
    }
    if (rule.triggerType === 'bundle') {
      ensureString(rule.productId, `bonusRules[${idx}].productId`, { max: 120 });
    }
  });

  // v1.1.1 作廢欄位（選填）
  (data.transactions ?? []).forEach((tx, idx) => {
    if (typeof tx.voided !== 'undefined') ensureBoolean(tx.voided, `transactions[${idx}].voided`);
    if (tx.voided === true && tx.voidReason != null) {
      ensureString(tx.voidReason, `transactions[${idx}].voidReason`, { max: 200, allowEmpty: true });
    }
    // v1.1.7 實際扣掉的庫存（選填）：{ 商品id: 數量 }
    if (typeof tx.stockDeducted !== 'undefined') {
      if (!isPlainObject(tx.stockDeducted)) throw new Error(tf('backupCheck.deductedObject', { idx }));
      Object.entries(tx.stockDeducted).forEach(([k, v]) => {
        ensureNumber(v, `transactions[${idx}].stockDeducted.${k}`);
        if (v < 0) throw new Error(tf('backupCheck.deductedNegative', { idx, k }));
      });
    }
  });

  (data.paymentMethods ?? []).forEach((pm, idx) => {
    ensureString(pm.name, `paymentMethods[${idx}].name`, { max: 80 });
    ensureBoolean(pm.enabled, `paymentMethods[${idx}].enabled`);
    ensureBoolean(pm.isDefault, `paymentMethods[${idx}].isDefault`);
    ensureNumber(pm.sortOrder, `paymentMethods[${idx}].sortOrder`);
  });

  assertBackupRecords(data); // v1.2.0 預購單與交易的明細
}

export default db;

// ===== 零用金（v1.1.2）：每個場次、每一天各一筆，報表頁算「錢箱應有」用 =====
export async function setEventCashFloat(eventId, dateKey, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  await db.transaction('rw', db.events, async () => {
    const evt = await db.events.get(eventId);
    if (!evt) throw new Error(t('db.noEvent'));
    await db.events.update(eventId, { cashFloats: { ...(evt.cashFloats ?? {}), [dateKey]: n } });
  });
  return n;
}

// ===== 結帳／預購取件寫入（v1.1.7 從頁面集中到這裡，方便測試） =====

/**
 * 扣庫存，回傳「實際扣掉幾個」{ 商品id: 數量 }，存進交易的 stockDeducted 給作廢用。
 * 庫存最低到 0；不限庫存或已刪除的商品不扣、不記。必須在 rw transaction 裡呼叫。
 */
async function deductStock(usage) {
  const deducted = {};
  for (const [productId, used] of usage) {
    const prod = await db.products.get(productId);
    if (!prod || typeof prod.stock !== 'number') continue;
    const actual = Math.min(Math.max(0, prod.stock), used);
    await db.products.update(productId, { stock: Math.max(0, prod.stock) - actual });
    deducted[productId] = actual;
  }
  return deducted;
}

/**
 * 存檔前最後一次確認可賣量（在庫 − 未取件預購保留）。不夠就丟出 code = STOCK_SHORT，整筆不寫。
 * 必須在 transaction 裡呼叫，範圍要含 products、preOrders、events。
 */
async function assertAvailable(usage, { excludePreorderId = null } = {}) {
  const [products, preOrders, events] = await Promise.all([
    db.products.bulkGet([...usage.keys()].filter(Boolean)), // 只讀用到的商品（商品含照片，全讀會慢）
    db.preOrders.where('status').equals('pending').toArray(),
    db.events.toArray(),
  ]);
  const reservations = buildReservations(preOrders, events, { excludeId: excludePreorderId });
  const shortages = findShortages(usage, products.filter(Boolean), reservations);
  if (shortages.length > 0) throw makeStockShortError(shortages);
}

/**
 * 現場銷售／電商登記：確認可賣量＋扣庫存＋寫交易，任何一步失敗就整筆回滾。
 * allowOver：電商平台已經賣掉的單一定要能登記，使用者看過提醒後才會帶 true。
 */
export async function commitSaleTx(tx, { allowOver = false } = {}) {
  return db.transaction('rw', db.products, db.transactions, db.preOrders, db.events, async () => {
    if (tx.type === 'online_store' && tx.externalOrderId) {
      const dup = await db.transactions.where('eventId').equals(tx.eventId)
        .filter((x) => !isVoided(x) && x.platform === tx.platform && x.externalOrderId === tx.externalOrderId)
        .first();
      if (dup) throw new Error(tf('db.duplicateOnline', { platform: tx.platform, externalOrderId: tx.externalOrderId, receiptNo: dup.receiptNo ?? '—' }));
    }
    if (!allowOver) await assertAvailable(txStockUsage(tx));
    const stockDeducted = await deductStock(txStockUsage(tx));
    await db.transactions.add({ ...tx, stockDeducted });
  });
}

/**
 * 預購取件：扣庫存＋寫交易＋預購單改「已取件」，任何一步失敗就整筆回滾。
 * 在 transaction 裡重新確認狀態，所以連點或兩個分頁同時按，也只會成功一次。
 * addOnTx：同批加購（另一筆交易），沒有就傳 null。
 */
export async function commitPreorderPickup(preorderTx, addOnTx = null) {
  return db.transaction('rw', db.products, db.preOrders, db.transactions, db.events, async () => {
    const po = await db.preOrders.get(preorderTx.preorderId);
    if (!po) throw new Error(t('db.noPreorder'));
    if (po.status === 'collected') throw new Error(t('db.alreadyCollected'));
    if (po.status === 'cancelled') throw new Error(t('db.alreadyCancelled'));

    const stockDeducted = await deductStock(txStockUsage(preorderTx));
    await db.transactions.add({ ...preorderTx, stockDeducted });

    // 先改狀態再檢查加購：這張單的保留已經用掉了，不能再算一次
    await db.preOrders.update(po.id, {
      status: 'collected',
      collectedAt: Date.now(),
      transactionId: preorderTx.id,
    });

    if (addOnTx) {
      await assertAvailable(txStockUsage(addOnTx));
      const addOnDeducted = await deductStock(txStockUsage(addOnTx));
      await db.transactions.add({ ...addOnTx, stockDeducted: addOnDeducted });
    }
  });
}

// ===== 預購單新增／修改／取消（v1.2.0）：不動在庫，只影響保留量 =====

const PREORDER_TABLES = () => [db.preOrders, db.products, db.events];

/** 新增或修改一張未取件的預購單。allowOver：超過可賣量時，使用者看過提醒才帶 true */
export async function savePreorder(po, { allowOver = false } = {}) {
  return db.transaction('rw', PREORDER_TABLES(), async () => {
    const existing = await db.preOrders.get(po.id);
    if (existing && existing.status !== 'pending') throw new Error(t('db.editPendingOnly'));

    if (String(po.orderId ?? '').trim()) {
      const siblings = await db.preOrders.where('eventId').equals(po.eventId).toArray();
      const dup = siblings.find((x) => x.id !== po.id && x.status !== 'cancelled' && preorderKey(x) === preorderKey(po));
      if (dup) throw new Error(tf('db.duplicatePreorder', { orderId: po.orderId, buyerName: dup.buyerName }));
    }
    if (!allowOver) await assertAvailable(txStockUsage(po), { excludePreorderId: po.id });

    await db.preOrders.put({ ...(existing ?? {}), ...po, status: 'pending', collectedAt: null, transactionId: null });
  });
}

/** 取消預購：保留紀錄、釋出庫存。已取件的要先到報表作廢 */
export async function cancelPreorder(id) {
  return db.transaction('rw', db.preOrders, async () => {
    const po = await db.preOrders.get(id);
    if (!po) throw new Error(t('db.noPreorder'));
    if (po.status !== 'pending') throw new Error(t('db.cancelPendingOnly'));
    await db.preOrders.update(id, { status: 'cancelled', cancelledAt: Date.now() });
  });
}

/** 取消錯了：改回未取件，重新保留庫存 */
export async function restorePreorder(id) {
  return db.transaction('rw', db.preOrders, async () => {
    const po = await db.preOrders.get(id);
    if (!po) throw new Error(t('db.noPreorder'));
    if (po.status !== 'cancelled') throw new Error(t('db.notCancelled'));
    await db.preOrders.update(id, { status: 'pending', cancelledAt: null });
  });
}

/** CSV 匯入：同一場次已經有的單不會重複新增，也不會被蓋掉 */
export async function importPreorders(eventId, list) {
  return db.transaction('rw', db.preOrders, async () => {
    const existing = await db.preOrders.where('eventId').equals(eventId).toArray();
    const result = splitNewPreorders(list, existing);
    if (result.fresh.length > 0) await db.preOrders.bulkAdd(result.fresh);
    return result;
  });
}

// ===== 作廢交易（v1.1.1）：保留紀錄、加回庫存、預購取件改回未取件 =====
// 全部包在同一個 transaction：任何一步失敗就整筆回滾
export async function voidTransaction(txId, { reason = '' } = {}) {
  return db.transaction('rw', db.transactions, db.products, db.preOrders, async () => {
    const tx = await db.transactions.get(txId);
    if (!tx) throw new Error(t('db.noTx'));
    if (isVoided(tx)) throw new Error(t('db.alreadyVoided'));

    for (const [productId, qty] of txStockToReturn(tx)) {
      const prod = await db.products.get(productId);
      if (!prod || typeof prod.stock !== 'number') continue; // 已刪除或不限庫存
      await db.products.update(productId, { stock: prod.stock + qty });
    }

    await db.transactions.update(txId, {
      voided: true,
      voidedAt: Date.now(),
      voidReason: normalizeVoidReason(reason),
    });

    let preorderReset = false;
    if (tx.type === 'preorder_pickup' && tx.preorderId) {
      const po = await db.preOrders.get(tx.preorderId);
      if (po && po.status === 'collected' && (!po.transactionId || po.transactionId === tx.id)) {
        await db.preOrders.update(po.id, { status: 'pending', collectedAt: null, transactionId: null });
        preorderReset = true;
      }
    }
    return { preorderReset };
  });
}
// ===== 備份：讀出所有資料 =====
export async function exportAllData() {
  // 包在同一個唯讀 transaction：備份到一半剛好結帳，也不會出現「有交易、沒扣庫存」的備份
  const tables = [
    db.events, db.categories, db.products, db.bonusRules,
    db.paymentMethods, db.preOrders, db.transactions,
  ];
  const [
    events,
    categories,
    products,
    bonusRules,
    paymentMethods,
    preOrders,
    transactions,
  ] = await db.transaction('r', tables, () => Promise.all(tables.map((tb) => tb.toArray())))

  return {
    version: CURRENT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    events,
    categories,
    products,
    bonusRules,
    paymentMethods,
    preOrders,
    transactions,
  }
}

// ===== 還原：把資料寫回所有資料表（舊版備份會先轉成目前格式） =====
// trusted：這台裝置自己存的還原點，不再驗證（避免自己的資料因為格式限制救不回來）
export async function importAllData(rawData, { trusted = false } = {}) {
  if (!trusted) validateBackupPayload(rawData);
  const data = migrateBackupPayload(rawData);

  await db.transaction(
    'rw',
    [
      db.events,
      db.categories,
      db.products,
      db.bonusRules,
      db.paymentMethods,
      db.preOrders,
      db.transactions,
    ],
    async () => {
      await db.events.clear()
      await db.categories.clear()
      await db.products.clear()
      await db.bonusRules.clear()
      await db.paymentMethods.clear()
      await db.preOrders.clear()
      await db.transactions.clear()

      if (data.events?.length) await db.events.bulkAdd(data.events)
      if (data.categories?.length) await db.categories.bulkAdd(data.categories)
      if (data.products?.length) await db.products.bulkAdd(data.products)
      if (data.bonusRules?.length) await db.bonusRules.bulkAdd(data.bonusRules)
      if (data.paymentMethods?.length) await db.paymentMethods.bulkAdd(data.paymentMethods)
      if (data.preOrders?.length) await db.preOrders.bulkAdd(data.preOrders)
      if (data.transactions?.length) await db.transactions.bulkAdd(data.transactions)
    }
  )
}
