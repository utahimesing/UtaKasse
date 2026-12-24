import Dexie from 'dexie';
import {
  CURRENT_BACKUP_VERSION,
  SUPPORTED_BACKUP_VERSIONS,
  migrateBackupPayload,
  migrateBonusRuleV3toV4,
} from './lib/migrations.js';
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
  if (typeof v !== 'string') throw new Error(`備份格式錯誤：${label} 必須是字串`);
  if (!allowEmpty && v.trim() === '') throw new Error(`備份格式錯誤：${label} 不可空白`);
  if (v.length > max) throw new Error(`備份格式錯誤：${label} 長度超過限制`);
}

function ensureNumber(v, label) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`備份格式錯誤：${label} 必須是數字`);
  }
}

function ensureBoolean(v, label) {
  if (typeof v !== 'boolean') throw new Error(`備份格式錯誤：${label} 必須是布林值`);
}

function ensureArray(v, label) {
  if (!Array.isArray(v)) throw new Error(`備份格式錯誤：${label} 必須是陣列`);
}

function validateTableRows(rows, tableName) {
  ensureArray(rows, tableName);
  const MAX_ROWS = 20000;
  if (rows.length > MAX_ROWS) {
    throw new Error(`備份格式錯誤：${tableName} 筆數超過上限 ${MAX_ROWS}`);
  }

  rows.forEach((row, idx) => {
    if (!isPlainObject(row)) throw new Error(`備份格式錯誤：${tableName}[${idx}] 必須是物件`);
    if (typeof row.id !== 'string' || row.id.trim() === '') {
      throw new Error(`備份格式錯誤：${tableName}[${idx}].id 必須是非空字串`);
    }
  });
}

/** 驗證「欄位」陣列（套組 bundleSlots 用 pickQty；合購 slots 用 qty） */
function validateSlots(slots, label, qtyKey) {
  ensureArray(slots, label);
  slots.forEach((slot, idx) => {
    if (!isPlainObject(slot)) throw new Error(`備份格式錯誤：${label}[${idx}] 必須是物件`);
    ensureNumber(slot[qtyKey], `${label}[${idx}].${qtyKey}`);
    if (slot[qtyKey] < 1) throw new Error(`備份格式錯誤：${label}[${idx}].${qtyKey} 必須 ≥ 1`);
    ensureArray(slot.poolProductIds, `${label}[${idx}].poolProductIds`);
  });
}

export function validateBackupPayload(data) {
  if (!isPlainObject(data)) throw new Error('備份格式錯誤：根節點必須是物件');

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
      throw new Error(`備份格式錯誤：不支援欄位 ${key}`);
    }
  });

  ensureNumber(data.version, 'version');
  if (!SUPPORTED_BACKUP_VERSIONS.includes(data.version)) {
    throw new Error(`備份版本不支援：${data.version}，目前支援版本 ${SUPPORTED_BACKUP_VERSIONS.join('／')}`);
  }
  ensureString(data.exportedAt, 'exportedAt', { max: 64 });
  if (Number.isNaN(Date.parse(data.exportedAt))) {
    throw new Error('備份格式錯誤：exportedAt 不是合法時間');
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
    // v1.1.2 零用金（選填）：{ 'YYYY-MM-DD': 金額 }
    if (typeof event.cashFloats !== 'undefined') {
      if (!isPlainObject(event.cashFloats)) throw new Error(`備份格式錯誤：events[${idx}].cashFloats 必須是物件`);
      Object.entries(event.cashFloats).forEach(([k, v]) => {
        ensureNumber(v, `events[${idx}].cashFloats.${k}`);
        if (v < 0) throw new Error(`備份格式錯誤：events[${idx}].cashFloats.${k} 必須 ≥ 0`);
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
      throw new Error(`備份格式錯誤：products[${idx}].type 只能是 single 或 bundle`);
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
        if (rule.comboPrice < 0) throw new Error(`備份格式錯誤：bonusRules[${idx}].comboPrice 必須 ≥ 0`);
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
      if (!isPlainObject(tx.stockDeducted)) throw new Error(`備份格式錯誤：transactions[${idx}].stockDeducted 必須是物件`);
      Object.entries(tx.stockDeducted).forEach(([k, v]) => {
        ensureNumber(v, `transactions[${idx}].stockDeducted.${k}`);
        if (v < 0) throw new Error(`備份格式錯誤：transactions[${idx}].stockDeducted.${k} 必須 ≥ 0`);
      });
    }
  });

  (data.paymentMethods ?? []).forEach((pm, idx) => {
    ensureString(pm.name, `paymentMethods[${idx}].name`, { max: 80 });
    ensureBoolean(pm.enabled, `paymentMethods[${idx}].enabled`);
    ensureBoolean(pm.isDefault, `paymentMethods[${idx}].isDefault`);
    ensureNumber(pm.sortOrder, `paymentMethods[${idx}].sortOrder`);
  });
}

export default db;

// ===== 零用金（v1.1.2）：每個場次、每一天各一筆，報表頁算「錢箱應有」用 =====
export async function setEventCashFloat(eventId, dateKey, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  await db.transaction('rw', db.events, async () => {
    const evt = await db.events.get(eventId);
    if (!evt) throw new Error('找不到場次');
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

/** 現場銷售：扣庫存＋寫交易，任何一步失敗就整筆回滾 */
export async function commitSaleTx(tx) {
  return db.transaction('rw', db.products, db.transactions, async () => {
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
  return db.transaction('rw', db.products, db.preOrders, db.transactions, async () => {
    const po = await db.preOrders.get(preorderTx.preorderId);
    if (!po) throw new Error('找不到這張預購單');
    if (po.status === 'collected') throw new Error('這張預購單已經取件了');

    const stockDeducted = await deductStock(txStockUsage(preorderTx));
    await db.transactions.add({ ...preorderTx, stockDeducted });

    if (addOnTx) {
      const addOnDeducted = await deductStock(txStockUsage(addOnTx));
      await db.transactions.add({ ...addOnTx, stockDeducted: addOnDeducted });
    }

    await db.preOrders.update(po.id, {
      status: 'collected',
      collectedAt: Date.now(),
      transactionId: preorderTx.id,
    });
  });
}

// ===== 作廢交易（v1.1.1）：保留紀錄、加回庫存、預購取件改回未取件 =====
// 全部包在同一個 transaction：任何一步失敗就整筆回滾
export async function voidTransaction(txId, { reason = '' } = {}) {
  return db.transaction('rw', db.transactions, db.products, db.preOrders, async () => {
    const tx = await db.transactions.get(txId);
    if (!tx) throw new Error('找不到這筆交易');
    if (isVoided(tx)) throw new Error('這筆交易已經作廢過了');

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

// ===== 還原：把資料寫回所有資料表（v3／v4 備份會先轉成 v5） =====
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
