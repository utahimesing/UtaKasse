/**
 * 銷售報表模型（v1.3.0，純函式）
 *
 * 報表頁和 Excel 都用這一份算，兩邊的數字才會一樣。
 * 作廢的交易不算進任何數字，只列在 voided。
 *
 * 錢分兩種：
 *   onsite  現場收到的錢：現場銷售＋預購尾款，依收款方式拆開，用來對錢箱
 *   offsite 場外已收的錢：預購已付（全額或訂金）＋電商各平台
 * 總銷售額 = onsite + offsite
 */
import { t, tf } from '../i18n/t.js';
import { regionOf } from './region.js';
import { inPeriod } from './period.js';
import { isVoided } from './voidTx.js';
import { describeBonus, describeBundleContents, describeTxItems, txDiscountTotal } from './reportModel.js';

export const CHANNEL_LABELS = { onsite: t('xlsx.onsiteShort'), preorder: t('xlsx.preorder'), online: t('xlsx.online') };
export const UNCATEGORIZED = t('common.uncategorized');
const NO_METHOD = t('tx.noMethod');

const num = (v) => Number(v) || 0;

export function channelOf(tx) {
  if (tx?.type === 'online_store') return 'online';
  if (tx?.type === 'preorder_pickup') return 'preorder';
  return 'onsite';
}

export function channelLabel(tx) {
  return CHANNEL_LABELS[channelOf(tx)];
}

/** 收款欄文字。有訂金的預購寫「訂金＋現金」，單獨篩「現金」時才不會把訂金也加進去 */
export function paymentText(tx) {
  const method = tx?.payments?.[0]?.methodName ?? '';
  const channel = channelOf(tx);
  if (channel === 'online') return tx.platform ?? (method || t('xlsx.online'));
  if (channel === 'preorder') {
    if (num(tx.subtotal) === 0) return t('tx.paidUp');
    return num(tx.depositAlreadyPaid) > 0 ? tf('tx.depositPlus', { method: method || NO_METHOD }) : method || NO_METHOD;
  }
  return method || NO_METHOD;
}

/** 這筆交易總共收了多少：這次收的＋（預購）之前已付的 */
function paidTotal(tx) {
  return num(tx.subtotal) + (channelOf(tx) === 'preorder' ? num(tx.depositAlreadyPaid) : 0);
}

function sortValue(v) {
  return v != null && Number.isFinite(Number(v)) ? Number(v) : Infinity;
}

function compareBySort(a, b) {
  const x = sortValue(a.sortOrder);
  const y = sortValue(b.sortOrder);
  if (x !== y) return x < y ? -1 : 1;
  return String(a.name).localeCompare(String(b.name), 'zh-Hant');
}

function addMoney(map, name, amount, extra = {}) {
  const row = map.get(name) ?? { name, amount: 0, count: 0, ...extra };
  row.amount += amount;
  row.count += 1;
  map.set(name, row);
}

export function buildSalesReport({ period, transactions, products = [], categories = [], price = regionOf(null).price }) {
  const all = (transactions ?? [])
    .filter((tx) => inPeriod(tx.date, period))
    .sort((a, b) => num(a.createdAt) - num(b.createdAt));
  const txs = all.filter((tx) => !isVoided(tx));

  const money = buildMoney(txs);
  const detail = buildLines(txs, products);
  const goodsTotal = detail.lines.filter((l) => l.type === 'item').reduce((s, l) => s + l.amount, 0);
  const discountTotal = txs.reduce((s, tx) => s + txDiscountTotal(tx), 0);

  return {
    period,
    txs: all,
    txCount: txs.length,
    ...money,
    goodsTotal,
    discountTotal,
    mismatches: detail.mismatches,
    mismatchTotal: detail.mismatches.reduce((s, m) => s + m.amount, 0),
    products: buildProducts(txs, products, categories),
    lines: detail.lines,
    lineTotals: {
      qty: detail.lines.reduce((s, l) => s + num(l.qty), 0),
      amount: detail.lines.reduce((s, l) => s + l.amount, 0),
    },
    voided: all.filter(isVoided).map((tx) => ({
      receiptNo: tx.receiptNo ?? '—',
      date: tx.date,
      time: shortTime(tx),
      channel: channelLabel(tx),
      name: describeTxItems(tx),
      payment: paymentText(tx),
      amount: num(tx.subtotal),
      note: [tf('tx.original', { price: price(num(tx.subtotal)) }), tx.voidReason, tx.note].filter(Boolean).join('；'),
    })),
  };
}

function buildMoney(txs) {
  const methods = new Map();
  const platforms = new Map();
  const days = new Map();
  const onsite = { saleTotal: 0, balanceTotal: 0, total: 0, count: 0 };
  const offsite = { preorderPaid: 0, preorderCount: 0, onlineTotal: 0, onlineCount: 0 };

  for (const tx of txs) {
    const channel = channelOf(tx);
    const subtotal = num(tx.subtotal);
    const day = days.get(tx.date) ?? { date: tx.date, onsite: 0, offsite: 0, total: 0, count: 0 };
    day.count += 1;

    if (channel === 'online') {
      addMoney(platforms, paymentText(tx), subtotal);
      offsite.onlineTotal += subtotal;
      offsite.onlineCount += 1;
      day.offsite += subtotal;
    } else {
      // 已付清的預購這次沒有收錢，不算進收款筆數
      if (channel === 'onsite' || subtotal > 0) {
        const pm = tx.payments?.[0];
        addMoney(methods, pm?.methodName ?? NO_METHOD, subtotal, { isCash: !!pm?.isCash });
        onsite.count += 1;
        onsite.total += subtotal;
        onsite[channel === 'onsite' ? 'saleTotal' : 'balanceTotal'] += subtotal;
        day.onsite += subtotal;
      }
      const deposit = channel === 'preorder' ? num(tx.depositAlreadyPaid) : 0;
      if (deposit > 0) {
        offsite.preorderPaid += deposit;
        offsite.preorderCount += 1;
        day.offsite += deposit;
      }
    }
    day.total = day.onsite + day.offsite;
    days.set(tx.date, day);
  }

  const methodRows = [...methods.values()].sort((a, b) => (Number(b.isCash) - Number(a.isCash)) || (b.amount - a.amount));
  const offsiteTotal = offsite.preorderPaid + offsite.onlineTotal;
  return {
    onsite: { ...onsite, methods: methodRows, cash: methodRows.filter((m) => m.isCash).reduce((s, m) => s + m.amount, 0) },
    offsite: {
      ...offsite,
      platforms: [...platforms.values()].sort((a, b) => b.amount - a.amount),
      total: offsiteTotal,
      count: offsite.preorderCount + offsite.onlineCount,
    },
    total: onsite.total + offsiteTotal,
    days: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

function shortTime(tx) {
  return String(tx.time ?? '').slice(0, 5);
}

/** 舊預購的品項可能沒有商品 id：名稱跟現有商品一樣就當成同一個，才不會分成兩列 */
function makeProductLookup(products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const byName = new Map(products.map((p) => [p.name, p]));
  return (productId, productName) => {
    const product = productId ? byId.get(productId) : byName.get(productName);
    return { product, key: product?.id ?? productId ?? `name:${productName ?? ''}` };
  };
}

function buildLines(txs, products) {
  const lookup = makeProductLookup(products);
  const lines = [];
  const mismatches = [];
  txs.forEach((tx, idx) => {
    const base = {
      receiptNo: tx.receiptNo ?? String(idx + 1),
      date: tx.date,
      time: shortTime(tx),
      channel: channelLabel(tx),
      payment: paymentText(tx),
    };
    const own = [];
    for (const it of tx.items ?? []) {
      const { product } = lookup(it.productId, it.productName);
      const contents = it.kind === 'bundle' ? describeBundleContents(it) : '';
      own.push({
        ...base, type: 'item', name: it.productName ?? product?.name ?? '', qty: num(it.qty), price: num(it.unitPrice),
        amount: num(it.qty) * num(it.unitPrice), extra: contents ? tf('tx.contains', { contents }) : '', categoryIds: product?.categoryIds ?? [],
      });
    }
    for (const d of tx.discounts ?? []) {
      if (!num(d.amount)) continue;
      const times = num(d.times) > 1 ? ` ×${d.times}` : '';
      own.push({ ...base, type: 'discount', name: tf('tx.discount', { v: d.ruleName ?? d.ruleId ?? '', times }), qty: null, price: null, amount: -num(d.amount), extra: '' });
    }
    // 預購總價可能含運費或優惠，跟商品金額加起來不同：獨立一列，明細合計才會等於實際收到的錢
    const diff = paidTotal(tx) - own.reduce((s, l) => s + l.amount, 0);
    if (diff !== 0) {
      own.push({ ...base, type: 'diff', name: t('tx.diff'), qty: null, price: null, amount: diff, extra: '' });
      mismatches.push({ receiptNo: base.receiptNo, amount: diff });
    }
    const gifts = (tx.bonusesTriggered ?? []).map(describeBonus).filter(Boolean).join('、');
    own.forEach(({ extra, ...line }, i) => {
      lines.push({ ...line, note: [extra, i === 0 && gifts ? tf('tx.gifts', { gifts }) : '', tx.note].filter(Boolean).join('；') });
    });
  });
  return { lines, mismatches };
}

const QTY_KEYS = ['onsite', 'preorder', 'online', 'qty', 'amount', 'inBundle', 'shipped'];

function emptyTotals() {
  return Object.fromEntries(QTY_KEYS.map((k) => [k, 0]));
}

function sumRows(rows) {
  const out = emptyTotals();
  for (const r of rows) for (const k of QTY_KEYS) out[k] += r[k];
  // 套組的內容物已經各自算過，套組本身不算出貨件數
  out.shipped = rows.filter((r) => !r.isBundle).reduce((s, r) => s + r.shipped, 0);
  return out;
}

/**
 * 商品統計：一個商品一列，依類別分組。
 * onsite / preorder / online＝單獨賣出的數量；inBundle＝被套組帶走的；shipped＝實際交出去的
 * stock＝現在庫存（null＝不限、undefined＝商品已刪除）
 */
function buildProducts(txs, products, categories) {
  const lookup = makeProductLookup(products);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const rows = new Map();

  const rowOf = (productId, productName, isBundle = false) => {
    const { product, key } = lookup(productId, productName);
    if (!rows.has(key)) {
      rows.set(key, {
        key,
        name: product?.name ?? productName ?? '',
        isBundle: isBundle || product?.type === 'bundle',
        category: categoryById.get(product?.categoryIds?.[0]) ?? null,
        sortOrder: product?.sortOrder,
        stock: product ? (typeof product.stock === 'number' ? product.stock : null) : undefined,
        prices: new Set(),
        ...emptyTotals(),
      });
    }
    return rows.get(key);
  };

  for (const tx of txs) {
    const channel = channelOf(tx);
    for (const it of tx.items ?? []) {
      const qty = num(it.qty);
      if (qty <= 0) continue;
      const row = rowOf(it.productId, it.productName, it.kind === 'bundle');
      row[channel] += qty;
      row.qty += qty;
      row.shipped += qty;
      row.amount += qty * num(it.unitPrice);
      row.prices.add(num(it.unitPrice));
      if (it.kind !== 'bundle') continue;
      for (const c of it.components ?? []) {
        const inner = rowOf(c.productId, c.productName);
        inner.inBundle += num(c.qty) * qty;
        inner.shipped += num(c.qty) * qty;
      }
    }
  }

  const groups = new Map();
  for (const { prices, category, ...row } of rows.values()) {
    if (row.shipped <= 0) continue;
    const id = category?.id ?? null;
    if (!groups.has(id)) groups.set(id, { id, name: category?.name ?? UNCATEGORIZED, sortOrder: category ? category.sortOrder : Infinity, rows: [] });
    // 同一個商品賣過不同價格時不寫單價，避免跟金額對不起來
    groups.get(id).rows.push({ ...row, price: prices.size === 1 ? [...prices][0] : null, mixedPrice: prices.size > 1 });
  }
  const sorted = [...groups.values()]
    .sort((a, b) => (Number(a.id == null) - Number(b.id == null)) || compareBySort(a, b))
    .map((g) => {
      const list = g.rows.sort(compareBySort);
      return { id: g.id, name: g.name, rows: list, subtotal: sumRows(list) };
    });
  const flat = sorted.flatMap((g) => g.rows);
  return { groups: sorted, totals: sumRows(flat), hasBundles: flat.some((r) => r.isBundle) };
}

/**
 * 合攤分帳用：每個有賣出商品的類別一份明細，只放商品列。
 * 折抵和價差屬於整筆交易，沒辦法公平拆給某個類別，所以不放。商品屬於多個類別時每一份都會出現。
 */
export function splitLinesByCategory(report, categories = []) {
  const items = report.lines.filter((l) => l.type === 'item');
  const known = new Set(categories.map((c) => c.id));
  const pick = (name, lines) => ({
    name, lines, totals: { qty: lines.reduce((s, l) => s + l.qty, 0), amount: lines.reduce((s, l) => s + l.amount, 0) },
  });
  return [
    ...[...categories].sort(compareBySort).map((c) => pick(c.name, items.filter((l) => l.categoryIds.includes(c.id)))),
    pick(UNCATEGORIZED, items.filter((l) => !l.categoryIds.some((id) => known.has(id)))),
  ].filter((s) => s.lines.length > 0);
}
