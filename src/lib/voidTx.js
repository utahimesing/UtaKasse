/**
 * 交易作廢（v1.1.1）純函式
 *
 * 作廢＝軟刪除：交易紀錄保留，只加上
 *   voided: true, voidedAt: epoch ms, voidReason: 字串
 * 報表和 Excel 的數字一律不計入；Excel「銷售明細」最下面另外列出。
 * 實際寫入資料庫的動作在 db.js 的 voidTransaction()。
 */
import { t } from '../i18n/t.js';
import { perUnitUsage } from './cart.js';

export const VOID_REASON_PRESETS = [t('void.reason.mistake'), t('void.reason.refund')];
export const VOID_REASON_MAX = 100;

export function isVoided(tx) {
  return tx?.voided === true;
}

/**
 * 這筆交易當初扣了哪些商品各幾個（作廢時要加回去）。
 * 跟結帳扣庫存的算法一致：單賣 ＋ 套組本身 ＋ 套組內容物。
 */
export function txStockUsage(tx) {
  const m = new Map();
  for (const it of tx?.items ?? []) {
    const qty = Number(it?.qty) || 0;
    if (qty <= 0) continue;
    for (const [pid, per] of perUnitUsage(it)) {
      if (!pid) continue;
      m.set(pid, (m.get(pid) ?? 0) + per * qty);
    }
  }
  return m;
}

/**
 * 作廢時實際要加回的庫存。
 * v1.1.7 起交易會記下當時「真的扣了幾個」（stockDeducted），庫存不足時不會加回過多；
 * 舊交易沒有這個欄位，沿用品項數量推算。
 */
export function txStockToReturn(tx) {
  const d = tx?.stockDeducted;
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    return new Map(Object.entries(d).filter(([, n]) => Number(n) > 0).map(([id, n]) => [id, Number(n)]));
  }
  return txStockUsage(tx);
}

export function normalizeVoidReason(reason) {
  return String(reason ?? '').trim().slice(0, VOID_REASON_MAX);
}
