/**
 * 庫存連動（v1.2.0）純函式
 *
 *   可賣 ＝ 在庫（products.stock）− 未取件預購保留
 *
 * - 保留量不存進資料庫，每次都從「未取件」的預購單算出來，所以不會跟預購單對不起來。
 * - 取件：在庫減少、保留同時消失；取消預購：保留消失；現場與電商銷售：在庫直接減少。
 * - 封存場次的預購單不保留（畫面上已經看不到，否則庫存會被看不見的單卡住）。
 * - 可賣量可能是負數，代表預購收太多，不夠給。
 */
import { tf } from '../i18n/t.js';
import { txStockUsage } from './voidTx.js';

export const STOCK_SHORT = 'STOCK_SHORT';

/** 剩這個數量以下就標成「快賣完」 */
export const LOW_STOCK = 5;

/** @returns Map<商品id, { qty, buyers: [{ name, qty }] }> */
export function buildReservations(preOrders, events, { excludeId = null } = {}) {
  const openEvents = new Map((events ?? []).filter((e) => !e.archived).map((e) => [e.id, e]));
  const map = new Map();
  for (const po of preOrders ?? []) {
    if (po.status !== 'pending' || po.id === excludeId || !openEvents.has(po.eventId)) continue;
    // 不是營業中場次的單要標出場次，否則在預購頁會找不到
    const evt = openEvents.get(po.eventId);
    const name = `${po.buyerName ?? ''}${evt.status === 'active' ? '' : `（${evt.name}）`}`;
    for (const [productId, qty] of txStockUsage(po)) {
      const entry = map.get(productId) ?? { qty: 0, buyers: [] };
      entry.qty += qty;
      entry.buyers.push({ name, qty });
      map.set(productId, entry);
    }
  }
  return map;
}

export function reservedQtyOf(productId, reservations) {
  return reservations?.get(productId)?.qty ?? 0;
}

/** 可賣量；null＝不限庫存。可能是負數（預購收太多） */
export function availableOf(product, reservations) {
  if (typeof product?.stock !== 'number') return null;
  return product.stock - reservedQtyOf(product.id, reservations);
}

/** 給商品卡用：stock 換成可賣量，另外附上在庫與保留 */
export function withAvailability(product, reservations) {
  const available = availableOf(product, reservations);
  return {
    ...product,
    stock: available === null ? null : Math.max(0, available),
    onHand: product.stock ?? null,
    reservedQty: reservedQtyOf(product.id, reservations),
  };
}

/** 這次要用掉的數量超過可賣量的商品 */
export function findShortages(usage, products, reservations) {
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const out = [];
  for (const [productId, need] of usage) {
    const product = byId.get(productId);
    const available = availableOf(product, reservations);
    if (available === null || need <= available) continue;
    const left = Math.max(0, available);
    out.push({ productId, name: product.name, need, available: left, over: need - left });
  }
  return out;
}

/** 目前就已經不夠給預購的商品 */
export function listOverbooked(products, reservations) {
  return (products ?? [])
    .map((p) => ({ productId: p.id, name: p.name, available: availableOf(p, reservations) }))
    .filter((x) => x.available !== null && x.available < 0)
    .map(({ productId, name, available }) => ({ productId, name, short: -available }));
}

export function describeShortages(shortages) {
  return shortages.map((s) => tf('stock.short', { name: s.name, available: s.available, need: s.need })).join('；');
}

export function makeStockShortError(shortages) {
  const err = new Error(describeShortages(shortages));
  err.code = STOCK_SHORT;
  err.shortages = shortages;
  return err;
}

/** 「小美、阿明 等 3 人」 */
export function describeBuyers(productId, reservations, max = 2) {
  const names = [...new Set((reservations?.get(productId)?.buyers ?? []).map((b) => b.name).filter(Boolean))];
  if (names.length <= max) return names.join('、');
  return tf('stock.moreBuyers', { join: names.slice(0, max).join('、'), length: names.length });
}

// ─── 預購匯入：避免同一份 CSV 匯入兩次 ─────────────────────
const norm = (v) => String(v ?? '').replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** 同一張單的判斷：有訂單編號看編號，沒有就看買家＋末五碼（跟 CSV 合併規則一致） */
export function preorderKey(po) {
  return norm(po.orderId) ? `id:${norm(po.orderId)}` : `buyer:${norm(po.buyerName)}__${norm(po.phoneLast5)}`;
}

function contentSignature(po) {
  const usage = [...txStockUsage(po)].map(([id, qty]) => `${id}x${qty}`).sort().join('|');
  return `${usage}#${po.totalPrice ?? 0}#${po.depositPaid ?? 0}`;
}

/**
 * 分成要新增的、已經有的（內容相同）、已經有但內容不同的。
 * 已存在的一律不動，避免蓋掉在 App 裡改過或取消的單。
 */
export function splitNewPreorders(incoming, existing) {
  const byKey = new Map();
  for (const po of existing ?? []) {
    const key = preorderKey(po);
    byKey.set(key, [...(byKey.get(key) ?? []), po]);
  }
  const fresh = [];
  const same = [];
  const changed = [];
  for (const po of incoming ?? []) {
    const matches = byKey.get(preorderKey(po));
    if (!matches) fresh.push(po);
    else if (matches.some((m) => contentSignature(m) === contentSignature(po))) same.push(po);
    else changed.push(po);
  }
  return { fresh, same, changed };
}

/** 預購單品項 → 交易品項（套組要保留內容物，取件才會扣到內容物的庫存） */
export function orderItemToTxItem(it) {
  const base = { productId: it.productId, productName: it.productName, qty: it.qty, unitPrice: it.unitPrice };
  if (it.kind !== 'bundle') return base;
  return { ...base, kind: 'bundle', components: (it.components ?? []).map((c) => ({ ...c })) };
}
