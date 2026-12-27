import { describe, it, expect } from 'vitest';
import { isVoided, txStockUsage, normalizeVoidReason } from '../voidTx.js';
import { buildSalesReport } from '../salesReport.js';
import { buildTransactionsCsvText, buildSummaryCsvText } from '../reporting.js';

const categories = [
  { id: 'c-poster', name: '海報', sortOrder: 1 },
  { id: 'c-book', name: '書', sortOrder: 2 },
];
const products = [
  { id: 'pa', name: '海報A', price: 220, categoryIds: ['c-poster'], sortOrder: 0 },
  { id: 'bk', name: '寫真書', price: 600, categoryIds: ['c-book'], sortOrder: 0 },
  { id: 'set', name: '大套組', price: 1200, categoryIds: [], sortOrder: 0, type: 'bundle', bundleSlots: [] },
];
const cash = [{ methodId: 'pm-01', methodName: '現金', amount: 0, isCash: true }];
const D = '2026-10-04';

const ok = { id: 'ok', receiptNo: 'OK111', date: D, createdAt: 1, time: '10:00:00', type: 'sale',
  items: [{ productId: 'pa', productName: '海報A', qty: 1, unitPrice: 220 }], subtotal: 220, payments: cash, depositAlreadyPaid: 0 };
// 結錯帳：寫真書只在這筆出現，作廢後不該多出一欄
const wrong = { id: 'bad', receiptNo: 'BAD22', date: D, createdAt: 2, time: '10:05:00', type: 'sale',
  items: [{ productId: 'bk', productName: '寫真書', qty: 2, unitPrice: 600 }], subtotal: 1100,
  discounts: [{ ruleId: 'r', ruleName: '折 100', times: 1, amount: 100 }], payments: cash, depositAlreadyPaid: 0,
  voided: true, voidedAt: 3, voidReason: '結錯帳' };
const pickupB = { id: 'pb', date: D, createdAt: 4, time: '11:00:00', type: 'preorder_pickup', preorderId: 'po1',
  items: [{ productId: 'pa', productName: '海報A', qty: 1, unitPrice: 220 }], subtotal: 120, payments: cash, depositAlreadyPaid: 100,
  voided: true, voidedAt: 5, voidReason: '' };
const txs = [ok, wrong, pickupB];

describe('作廢判斷', () => {
  it('只有 voided === true 才算作廢', () => {
    expect(isVoided(wrong)).toBe(true);
    expect(isVoided(ok)).toBe(false);
    expect(isVoided({ voided: 'true' })).toBe(false);
    expect(isVoided(null)).toBe(false);
    expect(txs.filter((t) => !isVoided(t)).map((t) => t.id)).toEqual(['ok']);
  });
  it('原因去頭尾空白、最多 100 字', () => {
    expect(normalizeVoidReason('  退款 ')).toBe('退款');
    expect(normalizeVoidReason(null)).toBe('');
    expect(normalizeVoidReason('x'.repeat(150))).toHaveLength(100);
  });
});

describe('作廢要加回的庫存', () => {
  it('單賣：數量照加', () => {
    expect([...txStockUsage(wrong)]).toEqual([['bk', 2]]);
  });
  it('套組：套組本身＋內容物 × 組數（跟結帳扣庫存一致）', () => {
    const tx = { items: [
      { productId: 'set', qty: 2, kind: 'bundle', components: [{ productId: 'pa', qty: 1 }, { productId: 'pb', qty: 2 }] },
      { productId: 'pa', qty: 1 },
    ] };
    expect(Object.fromEntries(txStockUsage(tx))).toEqual({ set: 2, pa: 3, pb: 4 });
  });
  it('沒有 productId（舊預購匯入）或數量 0 的品項跳過', () => {
    const tx = { items: [{ productName: '舊品', qty: 1 }, { productId: 'pa', qty: 0 }] };
    expect(txStockUsage(tx).size).toBe(0);
  });
});

describe('報表不計入作廢，另外列出', () => {
  const r = buildSalesReport({ period: D, transactions: txs, products, categories });

  it('金額、商品、明細都只算有效交易', () => {
    expect(r.txCount).toBe(1);
    expect(r.total).toBe(220);
    expect(r.onsite).toMatchObject({ total: 220, saleTotal: 220, balanceTotal: 0, count: 1 });
    expect(r.offsite.total).toBe(0);
    expect(r.discountTotal).toBe(0);
    expect(r.lines.map((l) => l.receiptNo)).toEqual(['OK111']);
    expect(r.products.groups.flatMap((g) => g.rows).map((p) => p.name)).toEqual(['海報A']);
    expect(r.mismatches).toEqual([]);
  });
  it('作廢紀錄保留原金額、內容與原因', () => {
    expect(r.voided).toHaveLength(2);
    expect(r.voided[0]).toMatchObject({ receiptNo: 'BAD22', time: '10:05', name: '寫真書×2', amount: 1100, note: '原 NT$1100；結錯帳' });
    expect(r.voided[1]).toMatchObject({ receiptNo: '—', channel: '預購', payment: '訂金＋現金', amount: 120 });
  });
});

describe('舊格式 CSV 也不計入作廢', () => {
  it('流水帳 CSV 只有有效交易', () => {
    const csv = buildTransactionsCsvText({ dateKey: D, transactions: txs });
    expect(csv).toContain('OK111');
    expect(csv).not.toContain('BAD22');
    expect(csv.split('\n')).toHaveLength(2);
  });
  it('摘要 CSV 實收合計只有 220', () => {
    const csv = buildSummaryCsvText({ dateKey: D, transactions: txs });
    expect(csv).toContain('✦ 今日現場實收合計,,,,NT$220');
  });
});
