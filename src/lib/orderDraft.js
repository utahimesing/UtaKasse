/**
 * 訂單表單的純函式（v1.2.0）：手動預購與電商登記共用
 *
 * 一行：{ key, productId, productName, unitPrice, qty, kind?, components? }
 * key 只給畫面用；CSV 匯入的單可能同一個商品有兩行、單價不同，所以不用 productId 當 key。
 */
import { createUUID } from '../db.js';
import { makeLineId } from './cart.js';

export function toInt(v) {
  return Math.max(0, parseInt(v, 10) || 0);
}

export function linesFromItems(items) {
  return (items ?? []).map((it) => ({
    key: createUUID(),
    productId: it.productId,
    productName: it.productName,
    unitPrice: toInt(it.unitPrice),
    qty: Math.max(1, toInt(it.qty)),
    ...(it.kind === 'bundle' ? { kind: 'bundle', components: (it.components ?? []).map((c) => ({ ...c })) } : {}),
  }));
}

/** 加一個商品：同商品、同套組內容就 +1，否則新增一行 */
export function addProductLine(lines, product, components = null) {
  const id = makeLineId(product.id, components);
  const idx = lines.findIndex((l) => makeLineId(l.productId, l.components) === id);
  if (idx >= 0) return lines.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
  return [...lines, {
    key: createUUID(),
    productId: product.id,
    productName: product.name,
    unitPrice: toInt(product.price),
    qty: 1,
    ...(components ? { kind: 'bundle', components } : {}),
  }];
}

/** 數量改成 0 就移除 */
export function setQty(lines, key, qty) {
  if (qty < 1) return lines.filter((l) => l.key !== key);
  return lines.map((l) => (l.key === key ? { ...l, qty } : l));
}

export function setUnitPrice(lines, key, price) {
  return lines.map((l) => (l.key === key ? { ...l, unitPrice: toInt(price) } : l));
}

export function linesTotal(lines) {
  return lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
}

export function itemsFromLines(lines) {
  return lines.map(({ productId, productName, unitPrice, qty, kind, components }) => ({
    productId, productName, qty, unitPrice, ...(kind === 'bundle' ? { kind, components } : {}),
  }));
}
