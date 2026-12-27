import { describe, it, expect } from 'vitest';
import { CURRENCIES, TIME_ZONES, regionOf, withRegion } from '../region.js';
import { getDateKey, getNextMidnightMs, getTimeHMS } from '../zonedTime.js';
import { quickCashOptions } from '../cash.js';
import { buildSalesReport } from '../salesReport.js';
import { overviewSheet } from '../exportXlsx.js';
import strings from '../../i18n/strings.js';

describe('場次的幣別與時區', () => {
  it('沒有設定、或是不認得的值，都當成台幣和台北', () => {
    for (const evt of [null, undefined, {}, { currency: 'XXX', timeZone: 'Mars/Base' }]) {
      expect(regionOf(evt)).toMatchObject({ currency: 'TWD', timeZone: 'Asia/Taipei', symbol: 'NT$' });
    }
  });
  it('金額符號照幣別；商品卡的 NT$、HK$ 只留 $', () => {
    expect(regionOf(null).price(1234)).toBe('NT$1,234');
    expect(regionOf(null).shortPrice(1234)).toBe('$1,234');
    expect(regionOf({ currency: 'JPY' }).price(1500)).toBe('¥1,500');
    expect(regionOf({ currency: 'MYR' }).shortPrice(20)).toBe('RM20');
  });
  it('同樣的設定回傳同一個物件（畫面才不會重複計算）', () => {
    expect(regionOf({ currency: 'JPY' })).toBe(regionOf({ currency: 'JPY', timeZone: 'Asia/Taipei' }));
  });
  it('補欄位時保留其他資料和已經選好的值', () => {
    expect(withRegion({ id: 'a' })).toEqual({ id: 'a', currency: 'TWD', timeZone: 'Asia/Taipei' });
    expect(withRegion({ id: 'a', currency: 'JPY', timeZone: 'Asia/Tokyo' })).toEqual({ id: 'a', currency: 'JPY', timeZone: 'Asia/Tokyo' });
  });
  it('每個幣別和時區都有中文名稱，時區都是瀏覽器認得的', () => {
    for (const c of CURRENCIES) expect(strings[`currency.${c.code}`]).toBeTruthy();
    for (const z of TIME_ZONES) {
      expect(strings[`timeZone.${z}`]).toBeTruthy();
      expect(getDateKey(new Date(0), z)).toMatch(/^(1970-01-01|1969-12-31)$/);
    }
  });
});

describe('照時區算日期', () => {
  const d = new Date('2026-12-27T15:30:00Z'); // 台北 23:30、東京隔天 00:30、洛杉磯早上 07:30
  it('同一個時間點，各地的日期和時間不同', () => {
    expect([getDateKey(d), getTimeHMS(d)]).toEqual(['2026-12-27', '23:30:00']);
    expect([getDateKey(d, 'Asia/Tokyo'), getTimeHMS(d, 'Asia/Tokyo')]).toEqual(['2026-12-28', '00:30:00']);
    expect([getDateKey(d, 'America/Los_Angeles'), getTimeHMS(d, 'America/Los_Angeles')]).toEqual(['2026-12-27', '07:30:00']);
  });
  it('距離午夜的時間也照時區', () => {
    expect(getNextMidnightMs(d)).toBe(30 * 60 * 1000 + 1000);
    expect(getNextMidnightMs(d, 'Asia/Tokyo')).toBe((23 * 60 + 30) * 60 * 1000 + 1000);
  });
});

describe('其他地方跟著幣別走', () => {
  it('現金快捷鍵用當地的鈔票', () => {
    expect(quickCashOptions(1200, regionOf({ currency: 'JPY' }).cashSteps)).toEqual([1200, 2000, 5000, 10000]);
  });
  it('作廢備註的原金額', () => {
    const tx = { id: 'x', date: 'D', createdAt: 1, type: 'sale', subtotal: 1500, voided: true, items: [], payments: [] };
    const report = buildSalesReport({ period: 'D', transactions: [tx], price: regionOf({ currency: 'JPY' }).price });
    expect(report.voided[0].note).toBe('原 ¥1,500');
  });
  it('Excel 總覽：不是台幣才寫金額單位，匯出時間照場次時區', () => {
    const report = buildSalesReport({ period: 'D', transactions: [] });
    const now = new Date('2026-12-27T15:30:00Z');
    const tokyo = JSON.stringify(overviewSheet(report, { eventName: 'E', region: regionOf({ currency: 'JPY', timeZone: 'Asia/Tokyo' }), now }));
    expect(tokyo).toContain('2026-12-28 00:30・金額單位 JPY');
    expect(JSON.stringify(overviewSheet(report, { eventName: 'E', now }))).not.toContain('金額單位');
  });
});
