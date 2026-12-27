/**
 * 幣別與時區：每個場次各自設定（v2.0.0）。
 * - 幣別只決定顯示的符號和現金快捷鍵，不做匯率換算；金額一律是整數。
 * - 場次沒有設定、或值不在清單裡（舊資料、壞掉的備份）時，用新台幣和台北時間。
 */
import { money } from './money.js';
import { DEFAULT_TIME_ZONE } from './zonedTime.js';

export const DEFAULT_CURRENCY = 'TWD';

/** cash：現金快捷鍵往上湊整的單位，照當地常用的鈔票 */
export const CURRENCIES = [
  { code: 'TWD', symbol: 'NT$', cash: [100, 500, 1000] },
  { code: 'JPY', symbol: '¥', cash: [1000, 5000, 10000] },
  { code: 'HKD', symbol: 'HK$', cash: [50, 100, 500] },
  { code: 'CNY', symbol: 'CN¥', cash: [10, 50, 100] },
  { code: 'KRW', symbol: '₩', cash: [5000, 10000, 50000] },
  { code: 'SGD', symbol: 'S$', cash: [10, 50, 100] },
  { code: 'MYR', symbol: 'RM', cash: [10, 50, 100] },
  { code: 'THB', symbol: '฿', cash: [100, 500, 1000] },
  { code: 'USD', symbol: 'US$', cash: [10, 20, 100] },
];

export const TIME_ZONES = [
  'Asia/Taipei', 'Asia/Tokyo', 'Asia/Hong_Kong', 'Asia/Shanghai', 'Asia/Seoul',
  'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Bangkok', 'America/Los_Angeles', 'America/New_York',
];

const cache = new Map();

/** 場次的幣別與時區；同樣的設定會回傳同一個物件，可以直接當 React 的相依值 */
export function regionOf(event) {
  const currency = CURRENCIES.find((c) => c.code === event?.currency) ?? CURRENCIES[0];
  const timeZone = TIME_ZONES.includes(event?.timeZone) ? event.timeZone : DEFAULT_TIME_ZONE;
  const key = `${currency.code}|${timeZone}`;
  if (!cache.has(key)) {
    const { symbol } = currency;
    // 商品卡很窄：NT$、HK$ 只留 $
    const shortSymbol = symbol.endsWith('$') ? '$' : symbol;
    cache.set(key, {
      currency: currency.code,
      symbol,
      cashSteps: currency.cash,
      timeZone,
      price: (n) => `${symbol}${money(n)}`,
      shortPrice: (n) => `${shortSymbol}${money(n)}`,
    });
  }
  return cache.get(key);
}

/** 補上場次的幣別與時區（資料庫升級、還原舊備份共用） */
export function withRegion(event) {
  const { currency, timeZone } = regionOf(event);
  return { ...event, currency, timeZone };
}
