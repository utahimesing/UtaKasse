import { t, tf } from '../i18n/t.js'
/**
 * 報表期間（v1.3.0）
 * 期間是一個字串：'all'（全部日期）、'2026-12'（整個月，只給電商銷售用）、'2026-12-27'（單日）
 */
export const PERIOD_ALL = 'all';

export function inPeriod(dateKey, period) {
  if (!dateKey || !period) return false;
  return period === PERIOD_ALL || dateKey === period || (isMonth(period) && dateKey.startsWith(`${period}-`));
}

function isMonth(period) {
  return /^\d{4}-\d{2}$/.test(period);
}

export function isSingleDay(period) {
  return period !== PERIOD_ALL && !isMonth(period);
}

export function periodLabel(period) {
  if (period === PERIOD_ALL) return t('period.all');
  return isMonth(period) ? tf('period.month', { period }) : period;
}

/** 檔名用：全部日期／202612／20261227 */
export function periodFileTag(period) {
  return period === PERIOD_ALL ? t('period.all') : String(period ?? '').replace(/-/g, '');
}

/** 有交易的日期，新的在前 */
export function dateKeysOf(transactions) {
  return [...new Set((transactions ?? []).map((t) => t.date).filter(Boolean))].sort().reverse();
}

/** 可以選的期間：全部 →（電商）每個月 → 每一天 */
export function periodChoices(dateKeys, { withMonths = false } = {}) {
  const months = withMonths ? [...new Set(dateKeys.map((d) => d.slice(0, 7)).filter(isMonth))] : [];
  return [PERIOD_ALL, ...months, ...dateKeys];
}

/** 選過的期間還在就沿用；否則今天；今天沒交易就用最新一天 */
export function resolvePeriod(picked, choices, dateKeys, today) {
  if (picked && choices.includes(picked)) return picked;
  if (dateKeys.length === 0 || dateKeys.includes(today)) return today;
  return dateKeys[0];
}

/**
 * 看某個場次時要一起算的電商交易：單日＝同一天登記的；全部日期＝場次第一天到最後一天之間登記的。
 */
export function onlineTxsForPeriod(onlineTxs, period, eventDateKeys) {
  if (period !== PERIOD_ALL) return (onlineTxs ?? []).filter((t) => inPeriod(t.date, period));
  if (eventDateKeys.length === 0) return [];
  const last = eventDateKeys[0];
  const first = eventDateKeys[eventDateKeys.length - 1];
  return (onlineTxs ?? []).filter((t) => t.date >= first && t.date <= last);
}
