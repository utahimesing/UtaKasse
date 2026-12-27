import { describe, it, expect } from 'vitest';
import { buildSalesReport, splitLinesByCategory } from '../salesReport.js';
import { describeTxItems } from '../reportModel.js';
import { buildSheets, buildXlsxArrayBuffer, buildXlsxFileName, sanitizeSheetName } from '../exportXlsx.js';
import { inPeriod, onlineTxsForPeriod, periodChoices, periodFileTag, PERIOD_ALL, resolvePeriod } from '../period.js';

const categories = [
  { id: 'c-book', name: '本子', sortOrder: 2 },
  { id: 'c-poster', name: '海報', sortOrder: 1 },
];
const products = [
  { id: 'pb', name: '海報B', price: 220, stock: 12, categoryIds: ['c-poster'], sortOrder: 1 },
  { id: 'pa', name: '海報A', price: 220, stock: 5, categoryIds: ['c-poster'], sortOrder: 0 },
  { id: 'bk', name: '寫真書', price: 600, stock: null, categoryIds: ['c-book'], sortOrder: 0 },
  { id: 'set', name: '大套組', price: 1200, stock: 0, categoryIds: [], type: 'bundle', bundleSlots: [] },
];
const cash = [{ methodName: '現金', isCash: true }];
const line = [{ methodName: 'LINE Pay', isCash: false }];
const D1 = '2026-12-26';
const D2 = '2026-12-27';
const it1 = (id, name, qty, unitPrice) => ({ productId: id, productName: name, qty, unitPrice });
let clock = 0;
const tx = (receiptNo, date, type, items, subtotal, extra = {}) => ({
  id: receiptNo, receiptNo, date, createdAt: (clock += 1), time: '10:05:33', type, items, subtotal, payments: cash, ...extra,
});

const txs = [
  tx('R1', D1, 'sale', [it1('pa', '海報A', 2, 220), it1('pb', '海報B', 1, 220), it1('bk', '寫真書', 1, 600)], 1100, {
    discounts: [{ ruleName: '海報任選 2 張 400', times: 1, amount: 40 }, { ruleName: '海報＋寫真書 700', times: 2, amount: 120 }],
    bonusesTriggered: [{ ruleName: '滿 1000 送小卡' }],
  }),
  tx('R2', D1, 'sale', [{ ...it1('set', '大套組', 1, 1200), kind: 'bundle', components: [{ productId: 'pa', productName: '海報A', qty: 2 }] }], 1200, { payments: line }),
  // 預購：付過訂金 300，現場收尾款 300
  tx('R3', D2, 'preorder_pickup', [it1('bk', '寫真書', 1, 600)], 300, { depositAlreadyPaid: 300, note: '小雨・A0001' }),
  // 預購：已付清 440
  tx('R4', D2, 'preorder_pickup', [it1('pb', '海報B', 2, 220)], 0, { depositAlreadyPaid: 440, payments: [{ methodName: '（已付清）', isCash: false }] }),
  tx('E1', D2, 'online_store', [it1('pa', '海報A', 1, 200)], 200, { platform: '賣貨便', payments: [{ methodName: '賣貨便', isCash: false }] }),
];
const all = buildSalesReport({ period: PERIOD_ALL, transactions: txs, products, categories });
const sumLines = (r) => r.lines.reduce((s, l) => s + l.amount, 0);

describe('期間', () => {
  it('單日、整月、全部', () => {
    expect([inPeriod(D1, D1), inPeriod(D1, D2), inPeriod(D1, '2026-12'), inPeriod(D1, '2026-11'), inPeriod(D1, PERIOD_ALL)]).toEqual([true, false, true, false, true]);
    expect(inPeriod(undefined, PERIOD_ALL)).toBe(false);
    expect([PERIOD_ALL, '2026-12', D2].map(periodFileTag)).toEqual(['全部日期', '202612', '20261227']);
  });
  it('可選期間：電商多了整月；沒選過就用今天，今天沒交易用最新一天', () => {
    const days = [D2, D1];
    expect(periodChoices(days)).toEqual([PERIOD_ALL, D2, D1]);
    expect(periodChoices(days, { withMonths: true })).toEqual([PERIOD_ALL, '2026-12', D2, D1]);
    expect(resolvePeriod(null, periodChoices(days), days, D1)).toBe(D1);
    expect(resolvePeriod(null, periodChoices(days), days, '2027-01-05')).toBe(D2);
    expect(resolvePeriod('2026-12', periodChoices(days), days, '2027-01-05')).toBe(D2); // 換場次後不存在的期間不沿用
    expect(resolvePeriod(null, [PERIOD_ALL], [], '2027-01-05')).toBe('2027-01-05');
  });
  it('一起算電商：單日看當天；全部日期看場次第一天到最後一天', () => {
    const online = ['2026-12-25', D1, D2, '2026-12-28'].map((date) => ({ date }));
    expect(onlineTxsForPeriod(online, D2, [D2, D1])).toEqual([{ date: D2 }]);
    expect(onlineTxsForPeriod(online, PERIOD_ALL, [D2, D1])).toEqual([{ date: D1 }, { date: D2 }]);
    expect(onlineTxsForPeriod(online, PERIOD_ALL, [])).toEqual([]);
  });
});

describe('總覽的錢', () => {
  it('現場＝現場銷售＋預購尾款；場外＝預購已付（含訂金）＋電商', () => {
    expect(all.onsite).toMatchObject({ saleTotal: 2300, balanceTotal: 300, total: 2600, cash: 1400, count: 3 });
    expect(all.offsite).toMatchObject({ preorderPaid: 740, preorderCount: 2, onlineTotal: 200, onlineCount: 1, total: 940 });
    expect(all.total).toBe(3540);
  });
  it('總銷售額＝商品金額−折抵＝明細合計', () => {
    expect(all.goodsTotal - all.discountTotal).toBe(all.total);
    expect(sumLines(all)).toBe(all.total);
    expect(all.lineTotals.amount).toBe(all.total);
    expect(all.mismatches).toEqual([]);
  });
  it('每天小計加起來等於全部，也等於各自單日的報表', () => {
    expect(all.days.map((d) => [d.date, d.onsite, d.offsite, d.total, d.count])).toEqual([[D1, 2300, 0, 2300, 2], [D2, 300, 940, 1240, 3]]);
    for (const d of all.days) expect(buildSalesReport({ period: d.date, transactions: txs }).total).toBe(d.total);
  });
  it('預購總價和商品金額不同：另列價差、寫出單號，明細合計仍等於收到的錢', () => {
    const shipping = tx('R9', D2, 'preorder_pickup', [it1('bk', '寫真書', 1, 600)], 0, { depositAlreadyPaid: 660 });
    const r = buildSalesReport({ period: D2, transactions: [shipping], products, categories });
    expect(r.mismatches).toEqual([{ receiptNo: 'R9', amount: 60 }]);
    expect([r.total, sumLines(r)]).toEqual([660, 660]);
  });
});

describe('商品統計', () => {
  const rows = Object.fromEntries(all.products.groups.flatMap((g) => g.rows).map((r) => [r.name, r]));
  it('一個商品一列，照類別、商品順序；分現場、預購、電商', () => {
    expect(all.products.groups.map((g) => [g.name, g.rows.map((r) => r.name)])).toEqual([['海報', ['海報A', '海報B']], ['本子', ['寫真書']], ['未分類', ['大套組']]]);
    expect(rows['海報A']).toMatchObject({ onsite: 2, preorder: 0, online: 1, qty: 3, amount: 640, inBundle: 2, shipped: 5, stock: 5 });
    expect(rows['海報B']).toMatchObject({ onsite: 1, preorder: 2, qty: 3, price: 220 });
  });
  it('賣過不同價格就不寫單價；類別小計加起來等於合計', () => {
    expect(rows['海報A']).toMatchObject({ price: null, mixedPrice: true });
    const sum = (k) => all.products.groups.reduce((s, g) => s + g.subtotal[k], 0);
    expect([sum('qty'), sum('amount')]).toEqual([all.products.totals.qty, all.goodsTotal]);
  });
  it('舊預購沒有商品 id 時用名稱對到同一列；已刪除的商品仍列出', () => {
    const r = buildSalesReport({ period: D1, products, categories, transactions: [
      tx('O1', D1, 'sale', [{ productName: '海報A', qty: 1, unitPrice: 220 }, it1('pa', '海報A', 1, 220), it1('gone', '舊徽章', 1, 60)], 500),
    ] });
    expect(r.products.groups.flatMap((g) => g.rows).map((x) => [x.name, x.qty, x.stock])).toEqual([['海報A', 2, 5], ['舊徽章', 1, undefined]]);
  });
});

describe('銷售明細', () => {
  it('一個品項一列，折抵自己一列，贈品只寫在第一列', () => {
    const r1 = all.lines.filter((l) => l.receiptNo === 'R1');
    expect(r1.map((l) => [l.name, l.qty, l.amount])).toEqual([
      ['海報A', 2, 440], ['海報B', 1, 220], ['寫真書', 1, 600], ['折抵：海報任選 2 張 400', null, -40], ['折抵：海報＋寫真書 700 ×2', null, -120],
    ]);
    expect(r1.map((l) => l.note)).toEqual(['贈品：滿 1000 送小卡', '', '', '', '']);
    expect(r1[0]).toMatchObject({ time: '10:05', channel: '現場', payment: '現金' });
  });
  it('有訂金的預購寫「訂金＋現金」，只篩「現金」不會多算訂金', () => {
    expect(['R3', 'R4', 'E1'].map((no) => all.lines.find((l) => l.receiptNo === no).payment)).toEqual(['訂金＋現金', '已付清', '賣貨便']);
    const cashOnly = all.lines.filter((l) => l.payment === '現金').reduce((s, l) => s + l.amount, 0);
    expect(cashOnly + all.onsite.balanceTotal).toBe(all.onsite.cash);
  });
  it('套組內容寫在備註', () => {
    expect(all.lines.find((l) => l.receiptNo === 'R2').note).toBe('內含：海報A×2');
    expect(describeTxItems(txs[1])).toBe('大套組[海報A×2]×1');
  });
  it('分帳：每個類別一份，沒分類的也不漏，加起來等於商品金額', () => {
    const parts = splitLinesByCategory(all, categories);
    expect(parts.map((p) => [p.name, p.totals.qty, p.totals.amount])).toEqual([['海報', 6, 1300], ['本子', 2, 1200], ['未分類', 1, 1200]]);
    expect(parts.reduce((s, p) => s + p.totals.amount, 0)).toBe(all.goodsTotal);
  });
});

describe('Excel 檔', () => {
  const open = async (report, options) => {
    const XLSX = await import('xlsx');
    const buf = await buildXlsxArrayBuffer(report, { eventName: 'CWT72_261226', categories, now: new Date('2026-12-27T08:30:00Z'), ...options });
    const cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'buffer' });
    return {
      wb: XLSX.read(buf, { type: 'array', cellFormula: true }),
      xml: (p) => new TextDecoder().decode(XLSX.CFB.find(cfb, p).content),
      grid: (wb, name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }),
    };
  };

  it('檔名與工作表名稱', () => {
    expect(buildXlsxFileName('CWT72_250601', '2025-06-01')).toBe('CWT72_250601_20250601_SALES.xlsx');
    expect(buildXlsxFileName('CWT72_250601', PERIOD_ALL)).toBe('CWT72_250601_全部日期_SALES.xlsx');
    const used = new Set();
    expect([sanitizeSheetName('A/B:C*D?[E]\\', used), sanitizeSheetName('ABCDE', used)]).toEqual(['ABCDE', 'ABCDE (2)']);
    expect(sanitizeSheetName('x'.repeat(40), used)).toHaveLength(31);
  });
  it('固定三張；勾選才加類別頁，類別跟固定頁同名也不會壞', async () => {
    expect((await open(all)).wb.SheetNames).toEqual(['總覽', '商品統計', '銷售明細']);
    expect((await open(all, { splitByCategory: true })).wb.SheetNames).toEqual(['總覽', '商品統計', '銷售明細', '海報', '本子', '未分類']);
    const clash = categories.map((c) => ({ ...c, name: '總覽' }));
    expect((await open(all, { splitByCategory: true, categories: clash })).wb.SheetNames.slice(3)).toEqual(['總覽 (2)', '總覽 (3)', '未分類']);
  });
  it('總覽數字、每天小計與對帳', async () => {
    const { wb, grid } = await open(all);
    const rows = grid(wb, '總覽');
    const amount = (label) => rows.find((r) => r[0] === label)?.[1];
    expect(rows[1][0]).toBe('全部日期・5 筆交易・匯出時間 2026-12-27 16:30');
    expect(['現金', 'LINE Pay', '現場合計（對錢箱用）', '預購已付（含訂金）', '電商・賣貨便', '場外合計', '總銷售額'].map(amount)).toEqual([1400, 1200, 2600, 740, 200, 940, 3540]);
    expect(amount('對帳檢查（跟商品金額比對）')).toBe('相符');
    expect(rows.find((r) => r[0] === D2).slice(1)).toEqual([300, 940, 1240]);
  });
  it('明細合計：存好的值正確，公式與篩選範圍剛好是資料列，合計前空一列', async () => {
    for (const period of [PERIOD_ALL, D1]) {
      const r = buildSalesReport({ period, transactions: txs, products, categories });
      const { wb } = await open(r);
      const ws = wb.Sheets['銷售明細'];
      const last = r.lines.length + 1;
      const total = last + 2;
      const [q, a] = period === PERIOD_ALL ? ['F', 'H'] : ['E', 'G'];
      expect(ws[`A${total}`].v).toBe('合計');
      expect(ws[`${q}${total}`]).toMatchObject({ v: r.lineTotals.qty, f: `SUBTOTAL(109,${q}2:${q}${last})` });
      expect(ws[`${a}${total}`]).toMatchObject({ v: r.total, f: `SUBTOTAL(109,${a}2:${a}${last})` });
      expect(ws['!autofilter'].ref.endsWith(String(last))).toBe(true);
      expect(ws[`${a}1`].v).toBe('小計');
    }
  });
  it('每列欄數和表頭一致（有沒有套組、日期、價差、折抵都一樣）', () => {
    const noBundle = buildSalesReport({ period: D2, products, categories, transactions: [...txs, tx('V1', D2, 'sale', [it1('pa', '海報A', 1, 220)], 200, { voided: true }), tx('X1', D2, 'sale', [it1('pa', '海報A', 1, 220)], 200)] });
    for (const r of [all, noBundle]) {
      for (const s of buildSheets(r, { categories, splitByCategory: true }).slice(1)) {
        const w = s.rows[0].cells.length;
        expect(s.widths).toHaveLength(w);
        for (const row of s.rows) expect([0, 1, w]).toContain(row.cells.length);
      }
    }
  });
  it('XML 順序與樣式合法：每個樣式編號都存在、表頭凍結、列印一頁寬', async () => {
    const { xml } = await open(all);
    const count = Number(xml('/xl/styles.xml').match(/<cellXfs count="(\d+)">/)[1]);
    for (const n of [1, 2, 3]) {
      const s = xml(`/xl/worksheets/sheet${n}.xml`);
      const order = ['<sheetPr>', '<dimension', '<sheetViews>', '<cols>', '<sheetData>', ...(n === 3 ? ['<autoFilter'] : []), '<pageMargins', '<pageSetup'].map((t) => s.indexOf(t));
      expect(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]))).toBe(true);
      const styles = [...s.matchAll(/<c r="[A-Z]+\d+" s="(\d+)"/g)].map((m) => Number(m[1]));
      expect(styles).toHaveLength((s.match(/<c r=/g) ?? []).length);
      expect(Math.max(...styles)).toBeLessThan(count);
      expect(s.includes('state="frozen"')).toBe(n !== 1);
    }
  });
  it('沒有交易也能產生', async () => {
    const { wb } = await open(buildSalesReport({ period: D1, transactions: [] }));
    expect(wb.SheetNames).toHaveLength(3);
  });
});
