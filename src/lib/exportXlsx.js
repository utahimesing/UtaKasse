/**
 * Excel 報表匯出（v1.3.0 新格式；SheetJS CE，動態載入，離線可用）
 * 固定 3 張：總覽、商品統計、銷售明細；合攤可以再加「每個類別一張」。
 */
import { t, tf } from '../i18n/t.js';
import { splitLinesByCategory } from './salesReport.js';
import { isSingleDay, periodFileTag, periodLabel } from './period.js';
import { getDateKey, getTimeHMS } from './zonedTime.js';
import { DEFAULT_CURRENCY, regionOf } from './region.js';

function sanitizeFileName(name) {
  const raw = String(name ?? '').trim() || t('event.fallback');
  return raw.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
}

export function buildXlsxFileName(eventName, period) {
  return `${sanitizeFileName(eventName)}_${periodFileTag(period)}_SALES.xlsx`;
}

/** Excel 工作表名稱：去掉 []:*?/\ 、截到 31 字、避免重複 */
export function sanitizeSheetName(name, used = new Set()) {
  const base = String(name ?? '').replace(/[[\]:*?/\\]/g, '').trim().slice(0, 31) || 'Sheet';
  let out = base;
  for (let n = 2; used.has(out); n += 1) {
    const suffix = ` (${n})`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out);
  return out;
}

// ── 樣式 ─────────────────────────────────────────────
// SheetJS 社群版寫不出儲存格樣式，所以這裡自己產生 styles.xml，再把樣式編號補進工作表。
const INK = 'FF174A41';
const FONTS = [
  '<sz val="11"/>', // 0 一般
  `<b/><sz val="18"/><color rgb="${INK}"/>`, // 1 標題
  '<sz val="11"/><color rgb="FF66736F"/>', // 2 灰字
  '<b/><sz val="11"/><color rgb="FFFFFFFF"/>', // 3 表頭
  '<b/><sz val="11"/>', // 4 粗體
  '<b/><sz val="14"/>', // 5 總額
];
const FILLS = [INK, 'FFEDF2F0', 'FFD5DDDA']; // 編號從 2 開始：2 表頭、3 小計、4 合計
const BORDERS = [
  '<left/><right/><top/><bottom/><diagonal/>',
  '<left/><right/><top/><bottom style="thin"><color rgb="FFD5DDDA"/></bottom><diagonal/>',
  `<left/><right/><top style="medium"><color rgb="${INK}"/></top><bottom/><diagonal/>`,
];
const NUM = 164; // 千分位，0 顯示成 –

/** 名稱 → [字型, 底色, 框線, 數字格式, 水平對齊, 自動換行] */
const STYLES = {
  base: [0, 0, 0, 0, null],
  title: [1, 0, 0, 0, null],
  sub: [2, 0, 0, 0, null],
  head: [3, 2, 0, 0, 'left'],
  headNum: [3, 2, 0, 0, 'right'],
  text: [0, 0, 1, 0, 'left'],
  wrap: [0, 0, 1, 0, 'left', true],
  num: [0, 0, 1, NUM, 'right'],
  subText: [4, 3, 1, 0, 'left'],
  subNum: [4, 3, 1, NUM, 'right'],
  totalText: [4, 4, 1, 0, 'left'],
  totalNum: [4, 4, 1, NUM, 'right'],
  grandText: [5, 0, 2, 0, 'left'],
  grandNum: [5, 0, 2, NUM, 'right'],
  muted: [2, 0, 1, 0, 'left', true],
};
const STYLE_INDEX = Object.fromEntries(Object.keys(STYLES).map((k, i) => [k, i]));

function buildStylesXml() {
  const list = (tag, items) => `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
  const xfs = Object.values(STYLES).map(([font, fill, border, fmt, align, wrap]) => (
    `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">`
    + `<alignment${align ? ` horizontal="${align}"` : ''}${align === 'left' ? ' indent="1"' : ''} vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`
  ));
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `<numFmts count="1"><numFmt numFmtId="${NUM}" formatCode="#,##0;-#,##0;&quot;–&quot;"/></numFmts>`
    + list('fonts', FONTS.map((f) => `<font>${f}<name val="Microsoft JhengHei"/><family val="2"/></font>`))
    + list('fills', [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      ...FILLS.map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`),
    ])
    + list('borders', BORDERS.map((b) => `<border>${b}</border>`))
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + list('cellXfs', xfs)
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '<dxfs count="0"/><tableStyles count="0"/></styleSheet>';
}

// ── 工作表內容 ───────────────────────────────────────
// 每張表：{ name, widths, rows: [{ height, cells: [{ v, s, f? }] }], freeze, filterRows, landscape }
const row = (height, ...cells) => ({ height, cells });
const cell = (v, s, f) => ({ v, s, f });

export function overviewSheet(report, { eventName, region = regionOf(null), now = new Date() } = {}) {
  const exportedAt = `${getDateKey(now, region.timeZone)} ${getTimeHMS(now, region.timeZone).slice(0, 5)}`;
  const unit = region.currency === DEFAULT_CURRENCY ? '' : tf('xlsx.unit', { currency: region.currency });
  const line = (label, amount, count) => row(21, cell(label, 'text'), cell(amount, 'num'), cell(count, 'num'));
  const total = (label, amount, count) => row(21, cell(label, 'subText'), cell(amount, 'subNum'), cell(count, 'subNum'));
  const head = (label, ...cols) => row(24, cell(label, 'head'), ...cols.map((c) => cell(c, 'headNum')));
  const gap = row(12);

  const rows = [
    row(30, cell(eventName || t('xlsx.title'), 'title')),
    row(18, cell(tf('xlsx.subtitle', { period: periodLabel(report.period), n: report.txCount, time: exportedAt }) + unit, 'sub')),
    gap,
  ];
  const { onsite, offsite } = report;
  if (onsite.count > 0 || offsite.count === 0) {
    rows.push(head(t('xlsx.onsite'), t('xlsx.amount'), t('xlsx.count')));
    for (const m of onsite.methods) rows.push(line(m.name, m.amount, m.count));
    rows.push(total(t('xlsx.onsiteTotal'), onsite.total, onsite.count), gap);
  }
  if (offsite.count > 0) {
    rows.push(head(t('xlsx.offsite'), t('xlsx.amount'), t('xlsx.count')));
    if (offsite.preorderCount > 0) rows.push(line(t('xlsx.preorderPaid'), offsite.preorderPaid, offsite.preorderCount));
    for (const p of offsite.platforms) rows.push(line(tf('xlsx.platform', { name: p.name }), p.amount, p.count));
    rows.push(total(t('xlsx.offsiteTotal'), offsite.total, offsite.count), gap);
  }
  rows.push(row(30, cell(t('xlsx.grandTotal'), 'grandText'), cell(report.total, 'grandNum'), cell('', 'grandText')));
  if (report.mismatches.length === 0) {
    rows.push(row(21, cell(t('xlsx.check'), 'text'), cell(t('xlsx.checkOk'), 'num'), cell('', 'text')));
  } else {
    rows.push(line(t('xlsx.mismatch'), report.mismatchTotal, report.mismatches.length));
    for (const m of report.mismatches) rows.push(row(21, cell(tf('xlsx.receipt', { receiptNo: m.receiptNo }), 'text'), cell(m.amount, 'num'), cell('', 'text')));
  }
  if (report.voided.length > 0) {
    rows.push(line(t('xlsx.voided'), report.voided.reduce((s, v) => s + v.amount, 0), report.voided.length));
  }
  if (report.days.length > 1) {
    rows.push(gap, head(t('xlsx.days'), t('xlsx.onsiteShort'), t('xlsx.offsiteShort'), t('xlsx.total')));
    for (const d of report.days) rows.push(row(21, cell(d.date, 'text'), cell(d.onsite, 'num'), cell(d.offsite, 'num'), cell(d.total, 'num')));
  }
  return { name: t('xlsx.overview'), widths: [30, 14, 12, 14], rows };
}

function stockText(r) {
  if (r.stock === undefined) return t('xlsx.deleted');
  return r.stock === null ? t('xlsx.unlimited') : r.stock;
}

export function productSheet(report) {
  const { groups, totals, hasBundles } = report.products;
  // 有賣套組時才多兩欄：商品被套組帶走幾個、實際交出去幾個
  const bundleCols = (t, s) => (hasBundles ? [cell(t.inBundle, s), cell(t.shipped, s)] : []);
  const sums = (label, t, textStyle, numStyle, amount = t.amount) => row(22,
    cell(label, textStyle), cell('', textStyle),
    cell(t.onsite, numStyle), cell(t.preorder, numStyle), cell(t.online, numStyle),
    cell(t.qty, numStyle), cell(amount, numStyle), ...bundleCols(t, numStyle), cell('', textStyle));
  const extra = (label, amount) => row(21,
    cell(label, 'text'), ...['', '', '', '', ''].map((v) => cell(v, 'text')), cell(amount, 'num'),
    ...(hasBundles ? [cell('', 'text'), cell('', 'text')] : []), cell('', 'text'));

  const rows = [row(24, cell(t('xlsx.product'), 'head'),
    ...[t('xlsx.unitPrice'), t('xlsx.onsiteShort'), t('xlsx.preorder'), t('xlsx.online'), t('xlsx.totalQty'), t('xlsx.sales'), ...(hasBundles ? [t('xlsx.inBundle'), t('xlsx.shipped')] : []), t('xlsx.stockNow')].map((h) => cell(h, 'headNum')))];
  for (const g of groups) {
    for (const r of g.rows) {
      rows.push(row(21, cell(r.name, 'text'), cell(r.price ?? (r.mixedPrice ? t('xlsx.mixed') : ''), 'num'),
        cell(r.onsite, 'num'), cell(r.preorder, 'num'), cell(r.online, 'num'),
        cell(r.qty, 'num'), cell(r.amount, 'num'), ...bundleCols(r, 'num'), cell(stockText(r), 'num')));
    }
    rows.push(sums(tf('xlsx.groupTotal', { name: g.name }), g.subtotal, 'subText', 'subNum'));
  }
  if (report.discountTotal > 0) rows.push(extra(t('xlsx.discount'), -report.discountTotal));
  if (report.mismatches.length > 0) rows.push(extra(t('xlsx.diff'), report.mismatchTotal));
  rows.push(sums(t('xlsx.total'), totals, 'totalText', 'totalNum', report.total));
  return { name: t('xlsx.products'), widths: [26, 9, 8, 8, 8, 11, 13, ...(hasBundles ? [11, 11] : []), 11], rows, freeze: true, landscape: true };
}

export function detailSheet(name, { lines, totals, voided = [], showDate = false, footnote = '' }) {
  const dateCell = (v, s) => (showDate ? [cell(v, s)] : []);
  const width = showDate ? 10 : 9;
  const rows = [row(24, cell(t('xlsx.receiptNo'), 'head'), ...dateCell(t('xlsx.date'), 'head'), cell(t('xlsx.time'), 'head'), cell(t('xlsx.channel'), 'head'), cell(t('xlsx.product'), 'head'),
    cell(t('xlsx.qty'), 'headNum'), cell(t('xlsx.unitPrice'), 'headNum'), cell(t('xlsx.subtotal'), 'headNum'), cell(t('xlsx.payment'), 'head'), cell(t('xlsx.note'), 'head'))];
  for (const l of lines) {
    rows.push(row(21, cell(l.receiptNo, 'text'), ...dateCell(l.date, 'text'), cell(l.time, 'text'), cell(l.channel, 'text'), cell(l.name, 'text'),
      cell(l.qty ?? '', 'num'), cell(l.price ?? '', 'num'), cell(l.amount, 'num'), cell(l.payment, 'text'), cell(l.note, 'text')));
  }
  const filterRows = rows.length;
  // 用 SUBTOTAL：在 Excel 篩選後，合計會跟著變成篩選出來的那幾列
  const qtyCol = showDate ? 'F' : 'E';
  const amountCol = showDate ? 'H' : 'G';
  const subtotal = (col) => (lines.length > 0 ? `SUBTOTAL(109,${col}2:${col}${filterRows})` : undefined);
  rows.push(row(6)); // 空一列：Excel 會把緊貼著的合計也當成篩選資料，篩選時就被藏起來
  rows.push(row(22, cell(t('xlsx.total'), 'totalText'), ...dateCell('', 'totalText'), ...['', '', ''].map((v) => cell(v, 'totalText')),
    cell(totals.qty, 'totalNum', subtotal(qtyCol)), cell('', 'totalText'), cell(totals.amount, 'totalNum', subtotal(amountCol)), cell('', 'totalText'), cell('', 'totalText')));
  if (footnote) rows.push(row(18, cell(footnote, 'sub')));
  if (voided.length > 0) {
    rows.push(row(12), row(24, ...Array.from({ length: width }, (_, i) => cell(i === 0 ? t('xlsx.voidedNotCounted') : '', 'subText'))));
    for (const v of voided) {
      rows.push(row(21, cell(v.receiptNo, 'muted'), ...dateCell(v.date, 'muted'), cell(v.time, 'muted'), cell(v.channel, 'muted'), cell(v.name, 'muted'),
        cell('', 'muted'), cell('', 'muted'), cell('', 'muted'), cell(v.payment, 'muted'), cell(v.note, 'muted')));
    }
  }
  return { name, widths: [10, ...(showDate ? [12] : []), 8, 8, 30, 8, 9, 11, 16, 34], rows, freeze: true, landscape: true, filterRows, filterCols: width };
}

export function buildSheets(report, { eventName, region, categories = [], splitByCategory = false, now } = {}) {
  const showDate = !isSingleDay(report.period);
  const sheets = [
    overviewSheet(report, { eventName, region, now }),
    productSheet(report),
    detailSheet(t('xlsx.details'), { lines: report.lines, totals: report.lineTotals, voided: report.voided, showDate }),
  ];
  if (splitByCategory) {
    for (const s of splitLinesByCategory(report, categories)) {
      sheets.push(detailSheet(s.name, { ...s, showDate, footnote: t('xlsx.categoryNote') }));
    }
  }
  return sheets;
}

// ── 寫成 xlsx ────────────────────────────────────────
function toWorksheet(XLSX, sheet) {
  const ws = XLSX.utils.aoa_to_sheet(sheet.rows.map((r) => r.cells.map((c) => c.v)));
  sheet.rows.forEach((r, ri) => r.cells.forEach((c, ci) => {
    if (c.f) ws[XLSX.utils.encode_cell({ r: ri, c: ci })].f = c.f;
  }));
  ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
  ws['!rows'] = sheet.rows.map((r) => ({ hpt: r.height }));
  ws['!margins'] = { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 };
  if (sheet.filterRows > 1) {
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sheet.filterRows - 1, c: sheet.filterCols - 1 } }) };
  }
  return ws;
}

/** 補上樣式編號、凍結表頭、列印縮成一頁寬 */
function decorateSheetXml(XLSX, xml, sheet) {
  const pane = sheet.freeze
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
    : '';
  return xml
    .replace(/<sheetPr>[\s\S]*?<\/sheetPr>|<sheetPr[^>]*\/>/, '')
    .replace('<dimension', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension')
    .replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>`)
    .replace(/<c r="([A-Z]+\d+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g, (_, addr, attrs, rest) => {
      const { r, c } = XLSX.utils.decode_cell(addr);
      const model = sheet.rows[r]?.cells[c];
      const s = STYLE_INDEX[model?.s] ?? 0;
      return model?.v === '' ? `<c r="${addr}" s="${s}"/>` : `<c r="${addr}" s="${s}"${attrs}${rest}`;
    })
    .replace(/<pageMargins[^>]*\/>/, (m) => `${m}<pageSetup paperSize="9" orientation="${sheet.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`);
}

/** 產生 xlsx 的 ArrayBuffer（給下載用；測試也能直接驗證） */
export async function buildXlsxArrayBuffer(report, options = {}) {
  const XLSX = await import('xlsx');
  const sheets = buildSheets(report, options);
  const wb = XLSX.utils.book_new();
  const used = new Set();
  const printTitles = [];
  sheets.forEach((s, i) => {
    const name = sanitizeSheetName(s.name, used);
    XLSX.utils.book_append_sheet(wb, toWorksheet(XLSX, s), name);
    // 列印超過一頁時，每頁都重複表頭
    if (s.freeze) printTitles.push({ Name: '_xlnm.Print_Titles', Sheet: i, Ref: `'${name.replace(/'/g, "''")}'!$1:$1` });
  });
  wb.Workbook = { Names: printTitles };

  const cfb = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })), { type: 'buffer' });
  const edit = (path, fn) => {
    const entry = XLSX.CFB.find(cfb, path);
    if (!entry) throw new Error(tf('xlsx.missingPart', { path }));
    entry.content = new TextEncoder().encode(fn(new TextDecoder().decode(entry.content)));
    entry.size = entry.content.length;
  };
  edit('/xl/styles.xml', buildStylesXml);
  sheets.forEach((s, i) => edit(`/xl/worksheets/sheet${i + 1}.xml`, (xml) => decorateSheetXml(XLSX, xml, s)));
  return XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array' });
}

export function downloadArrayBuffer(buffer, filename, mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const blob = new Blob([buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 延後 revoke：iOS Safari 需要時間開始下載
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportSalesXlsx(report, { eventName, region, categories, splitByCategory }) {
  const buffer = await buildXlsxArrayBuffer(report, { eventName, region, categories, splitByCategory });
  const filename = buildXlsxFileName(eventName, report.period);
  downloadArrayBuffer(buffer, filename);
  return filename;
}
