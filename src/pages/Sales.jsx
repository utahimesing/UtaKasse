import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Gift, Grid2x2, Grid3x3, TriangleAlert } from 'lucide-react';
import ProductCard from '../components/ProductCard.jsx';
import CheckoutModal from '../components/CheckoutModal.jsx';
import BundlePickerModal from '../components/BundlePickerModal.jsx';
import Toast from '../components/Toast.jsx';
import Button from '../components/Button.jsx';
import EmptyState from '../components/EmptyState.jsx';
import db, { createUUID, commitSaleTx } from '../db.js';
import { evalBonuses } from '../lib/bonuses.js';
import { calcCartTotals } from '../lib/promo.js';
import {
  addLine, setLineQty, removeLine, makeSingleLine, makeBundleLine,
  maxQtyForLine, qtyOfProductInCart, lineToTxItem, remainingStock, syncCartWithProducts,
} from '../lib/cart.js';
import { STOCK_SHORT, availableOf, describeBuyers, reservedQtyOf, withAvailability } from '../lib/inventory.js';
import { generateUniqueReceiptNo } from '../lib/receipt.js';
import { getDateKey, getTimeHMS } from '../lib/zonedTime.js';
import { pickDefaultPaymentId } from '../lib/cash.js';
import { useToast } from '../lib/useToast.js';
import { t, tf } from '../i18n/t.js';
import { regionOf } from '../lib/region.js';
import { useRegion } from '../lib/useRegion.js';
import { border, icon, kit, ui } from '../lib/uiPalette.js';

const COLUMNS_KEY = 'utakasse.gridColumns'; // 商品一排幾個：每台裝置各自記住，不進備份

const S = {
  page: { height: '100%', minHeight: 230, display: 'flex', flexDirection: 'column' },
  bar: { display: 'flex', gap: 8, padding: '10px 16px', borderTop: border.line, background: ui.white, flexShrink: 0 },
  undo: {
    flex: '0 0 auto', minWidth: 84, padding: '0 10px', borderRadius: 12, border: 'none', background: ui.fill, color: ui.ink,
    fontWeight: 700, fontSize: 15, lineHeight: 1.25, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none',
  },
};

function readColumns() {
  try {
    return localStorage.getItem(COLUMNS_KEY) === '2' ? 2 : 3;
  } catch {
    return 3;
  }
}

function isUncategorizedCategory(category) {
  if (category === null || category === undefined) return true;
  return String(category).trim() === '';
}

function isArchivedProduct(product) {
  const v = product?.archived;
  return v === true || String(v).toLowerCase() === 'true' || String(v) === '1';
}

function isNewProduct(product) {
  const v = product?.isNew;
  return v === true || String(v).toLowerCase() === 'true' || String(v) === '1';
}

export default function Sales({ products = [], categories = [], reservations, refreshProducts, cart, setCart, hasEvent, onOpenSettings }) {
  const { price } = useRegion();
  const [columns, setColumns] = useState(readColumns);
  const [activeCategory, setActiveCategory] = useState(t('common.all'));
  const [bundlePicking, setBundlePicking] = useState(null); // 正在選款的套組商品

  const [bonusRules, setBonusRules] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [selectedPaymentId, setSelectedPaymentId] = useState(null);

  const [cashInput, setCashInput] = useState('0');
  const [checkoutPhase, setCheckoutPhase] = useState('idle'); // idle | processing | done
  const [showCheckout, setShowCheckout] = useState(false);
  const [giftReminder, setGiftReminder] = useState(null); // { receiptNo, gifts: string[] }
  const committingRef = useRef(false); // 擋連點：同一時間只允許一筆結帳
  const toast = useToast();

  useEffect(() => {
    async function load() {
      await refreshProducts?.();
      // 剛才可能去改了商品或匯入備份，購物車跟最新的商品對一次
      const latest = await db.products.toArray();
      setCart((prev) => syncCartWithProducts(prev, latest));

      const rules = await db.bonusRules.orderBy('sortOrder').toArray();
      setBonusRules(rules);

      const allPaymentMethods = await db.paymentMethods.toArray();
      const pms = allPaymentMethods
        .filter((m) => !!m.enabled)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      setPaymentMethods(pms);
      // 付款方式清單變動時，選到的付款方式若已不存在就退回預設
      setSelectedPaymentId((prev) => (prev && pms.some((m) => m.id === prev) ? prev : pickDefaultPaymentId(pms)));
    }
    load().catch((e) => console.error(e));
  }, [refreshProducts, setCart]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // 收銀台一律用「可賣量」（在庫 − 未取件預購保留），不是在庫
  const getStock = useCallback(
    (productId) => availableOf(productsById.get(productId), reservations),
    [productsById, reservations],
  );

  const categoryTabs = useMemo(() => {
    const normalized = categories.length > 0
      ? categories.map((c) => (typeof c === 'string' ? { id: c, name: c } : c))
      : [{ id: t('common.all'), name: t('common.all') }];
    const hasUncategorized = products.some((p) => isUncategorizedCategory(p.category) && !(Array.isArray(p.categoryIds) && p.categoryIds.length > 0));
    if (hasUncategorized && !normalized.some((c) => c.name === t('common.uncategorized'))) {
      return [...normalized, { id: t('common.uncategorized'), name: t('common.uncategorized') }];
    }
    return normalized;
  }, [categories, products]);

  // 選到的類別被刪掉時退回「全部」：在 render 時決定，不用 effect 裡 setState
  const effectiveCategory = useMemo(() => {
    if (activeCategory === t('common.all')) return activeCategory;
    return categoryTabs.some((c) => c.name === activeCategory) ? activeCategory : t('common.all');
  }, [activeCategory, categoryTabs]);

  const categoryNameToId = useMemo(() => {
    const map = new Map();
    categoryTabs.forEach((c) => {
      if (c.name && c.id) map.set(c.name, c.id);
    });
    return map;
  }, [categoryTabs]);

  const visibleProducts = useMemo(() => {
    const sellingProducts = products.filter((p) => !isArchivedProduct(p));
    let filtered = sellingProducts;
    if (effectiveCategory === t('common.uncategorized')) {
      filtered = sellingProducts.filter(
        (p) =>
          isUncategorizedCategory(p.category) &&
          !(Array.isArray(p.categoryIds) && p.categoryIds.length > 0),
      );
    } else if (effectiveCategory !== t('common.all')) {
      const selectedCategoryId = categoryNameToId.get(effectiveCategory);
      filtered = sellingProducts.filter((p) => {
        const legacyMatch = String(p.category ?? '').trim() === effectiveCategory;
        const relationMatch = Array.isArray(p.categoryIds) && selectedCategoryId
          ? p.categoryIds.includes(selectedCategoryId)
          : false;
        return legacyMatch || relationMatch;
      });
    }
    return [...filtered].sort((a, b) => {
      const aOrder = a.sortOrder;
      const bOrder = b.sortOrder;
      const aHasOrder = aOrder != null && Number.isFinite(Number(aOrder));
      const bHasOrder = bOrder != null && Number.isFinite(Number(bOrder));
      if (aHasOrder && bHasOrder && aOrder !== bOrder) return aOrder - bOrder;
      if (aHasOrder !== bHasOrder) return aHasOrder ? -1 : 1;
      return Number(isNewProduct(b)) - Number(isNewProduct(a));
    });
  }, [products, effectiveCategory, categoryNameToId]);

  // 合購折扣（全購物車最佳化）：購物車一有變動就重算
  const totals = useMemo(() => calcCartTotals(cart, bonusRules), [cart, bonusRules]);
  const totalAmount = totals.subtotal;

  // 滿額禮用折扣後金額判斷；合購 gift 模式看能不能湊滿一組
  const cartItemsForBonuses = useMemo(() => {
    return cart.map((it) => ({
      productId: it.productId,
      qty: it.qty,
      kind: it.kind,
      sub: it.unitPrice * it.qty - (totals.discountByProductId.get(it.productId) ?? 0),
      catIds: it.categoryIds ?? [],
    }));
  }, [cart, totals]);

  const bonusesTriggered = useMemo(() => {
    return evalBonuses(cartItemsForBonuses, bonusRules);
  }, [cartItemsForBonuses, bonusRules]);

  const selectedPayment = useMemo(() => {
    return paymentMethods.find((m) => m.id === selectedPaymentId) ?? null;
  }, [paymentMethods, selectedPaymentId]);

  const cashValue = useMemo(() => {
    const n = parseInt(cashInput, 10);
    return Number.isFinite(n) ? n : 0;
  }, [cashInput]);

  const changeAmount = useMemo(() => cashValue - totalAmount, [cashValue, totalAmount]);

  async function ensureActiveEvent() {
    const allEvents = await db.events.toArray();
    const evt = allEvents.find((e) => e.status === 'active' && !e.archived) ?? null;
    if (!evt) throw new Error('NO_ACTIVE_EVENT');
    return evt;
  }

  function clearLast() {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.qty > 1) return setLineQty(prev, last.lineId, last.qty - 1, getStock);
      return prev.slice(0, -1);
    });
  }

  function changeColumns() {
    const next = columns === 3 ? 2 : 3;
    setColumns(next);
    try {
      localStorage.setItem(COLUMNS_KEY, String(next));
    } catch (e) {
      console.error(e); // 無痕模式存不了，這次照樣能用
    }
  }

  function clearAll() {
    setCart([]);
    setCashInput('0');
  }

  function selectPayment(method) {
    setSelectedPaymentId(method.id);
    setCashInput('0');
  }

  function addToCart(product) {
    setGiftReminder(null); // 開始點下一位客人 → 收起上一筆的贈品提醒
    if ((product.type ?? 'single') === 'bundle') {
      setBundlePicking(product);
      return;
    }
    if (remainingStock(product.id, cart, getStock) === 0) {
      const reserved = reservedQtyOf(product.id, reservations);
      toast.show(reserved > 0
        ? tf('sales.reservedToast', { name: product.name, n: Math.min(reserved, product.stock), who: describeBuyers(product.id, reservations) })
        : tf('sales.noStockToast', { name: product.name }));
      return;
    }
    setCart((prev) => addLine(prev, makeSingleLine(product), getStock));
  }

  function confirmBundle(components) {
    const product = bundlePicking;
    setBundlePicking(null);
    if (!product) return;
    setCart((prev) => addLine(prev, makeBundleLine(product, components), getStock));
  }

  function incQty(lineId) {
    setCart((prev) => {
      const line = prev.find((x) => x.lineId === lineId);
      return line ? setLineQty(prev, lineId, line.qty + 1, getStock) : prev;
    });
  }

  function decQty(lineId) {
    setCart((prev) => {
      const line = prev.find((x) => x.lineId === lineId);
      return line ? setLineQty(prev, lineId, line.qty - 1, getStock) : prev;
    });
  }

  function removeFromCart(lineId) {
    setCart((prev) => removeLine(prev, lineId));
    if (cart.length === 1) setShowCheckout(false); // 移除最後一項：回到商品頁
    toast.show(t('sales.removed'));
  }

  const getMaxQty = useCallback((line) => maxQtyForLine(line, cart, getStock), [cart, getStock]);

  async function commitSale() {
    let event;
    try {
      event = await ensureActiveEvent();
    } catch (e) {
      if (e?.message === 'NO_ACTIVE_EVENT') {
        toast.show(t('sales.noEventToast'), 'error');
        return null;
      }
      throw e;
    }
    const createdAt = Date.now();
    const { timeZone } = regionOf(event);
    const dateKey = getDateKey(new Date(createdAt), timeZone);
    const time = getTimeHMS(new Date(createdAt), timeZone);

    const payments = selectedPayment ? [
      { methodId: selectedPayment.id, methodName: selectedPayment.name, amount: totalAmount, isCash: selectedPayment.isCash },
    ] : [];

    const bonuses = bonusesTriggered.map((b) => ({
      ruleId: b.ruleId,
      ruleName: b.ruleName,
      bonusText: b.bonusText,
    }));

    const receiptNo = await generateUniqueReceiptNo();
    const tx = {
      id: createUUID(),
      receiptNo,
      eventId: event.id,
      date: dateKey,
      createdAt,
      time,
      type: 'sale',
      preorderId: null,
      items: cart.map(lineToTxItem),
      subtotal: totalAmount,                    // 折扣後實收（沿用欄位）
      grossAmount: totals.grossAmount,          // 折扣前
      discounts: totals.discounts,              // [{ ruleId, ruleName, times, amount }]
      discountApproximate: !!totals.approximate,
      payments,
      depositAlreadyPaid: 0,
      bonusesTriggered: bonuses,
      note: null,
    };

    await commitSaleTx(tx); // 扣庫存＋寫交易，見 db.js
    return receiptNo;
  }

  async function onCheckout() {
    if (totalAmount <= 0) return;
    if (checkoutPhase !== 'idle' || committingRef.current) return;

    if (selectedPayment?.isCash) {
      const cashInt = parseInt(cashInput, 10) || 0;
      if (cashInt < totalAmount) {
        toast.show(t('sales.cashShort'), 'error');
        return;
      }
    }

    committingRef.current = true;
    setCheckoutPhase('processing');

    // 結帳成功後畫面會清空，先把要提醒的東西記下來
    const change = selectedPayment?.isCash ? changeAmount : 0;
    const gifts = bonusesTriggered.map((b) => b.bonusText ?? b.ruleName).filter(Boolean);

    try {
      const receiptNo = await commitSale();
      if (!receiptNo) {
        setCheckoutPhase('idle');
        return;
      }
      setCheckoutPhase('done');
      // 走到這裡交易已經存好了：畫面更新失敗不能顯示「儲存失敗」，否則會讓人重複結帳
      try {
        await refreshProducts?.();
      } catch (e) {
        console.error(e);
      }
      // 0.8s animation window
      setTimeout(() => {
        setCart([]);
        setCashInput('0');
        setCheckoutPhase('idle');
        // 每筆結完回到預設收款方式（通常是現金），避免沿用上一位客人的 LINE Pay
        setSelectedPaymentId(pickDefaultPaymentId(paymentMethods));
        const doneMsg = tf('sales.done', { no: receiptNo });
        toast.show(change > 0 ? `${doneMsg}｜${tf('sales.toastChange', { amount: price(change) })}` : doneMsg, 'success');
        setGiftReminder(gifts.length > 0 ? { receiptNo, gifts } : null);
        setShowCheckout(false);
      }, 800);
    } catch (e) {
      console.error(e);
      setCheckoutPhase('idle');
      if (e?.code === STOCK_SHORT) {
        // 結帳前庫存或預購有變動：這筆沒有存，更新數量讓使用者改購物車
        await refreshProducts?.().catch((err) => console.error(err));
        toast.show(tf('sales.stockShort', { detail: e.message }), 'error');
      } else {
        toast.show(t('admin.err.saveFailed'), 'error');
      }
    } finally {
      committingRef.current = false;
    }
  }

  const isCartEmpty = cart.length === 0;
  const totalQty = useMemo(() => cart.reduce((s, it) => s + it.qty, 0), [cart]);

  const ColumnsIcon = columns === 3 ? Grid2x2 : Grid3x3;

  return (
    <div style={S.page}>
      {hasEvent ? null : (
        <div style={{ ...kit.notice('warn'), ...kit.split, margin: '4px 16px 8px', padding: '8px 8px 8px 14px', flexShrink: 0 }} role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><TriangleAlert size={icon.button} style={{ flexShrink: 0 }} />{t('sales.noEventHint')}</span>
          <Button variant="secondary" size="sm" style={{ flexShrink: 0 }} onClick={() => onOpenSettings('events')}>{t('sales.setEvent')}</Button>
        </div>
      )}

      {giftReminder ? (
        <div style={{ ...kit.notice('warn'), ...kit.split, margin: '4px 16px 8px', padding: '8px 8px 8px 14px', flexShrink: 0 }} role="alert">
          <span style={{ display: 'flex', gap: 10, minWidth: 0 }}>
            <Gift size={icon.nav} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              {tf('sales.giftReminderTitle', { no: giftReminder.receiptNo })}
              <b style={{ display: 'block', fontSize: 17, lineHeight: 1.35, wordBreak: 'break-word' }}>{giftReminder.gifts.join('、')}</b>
            </span>
          </span>
          <Button size="sm" style={{ flexShrink: 0 }} onClick={() => setGiftReminder(null)}>{t('sales.giftDone')}</Button>
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, padding: '2px 8px 8px 0' }}>
        <div className="chips" style={{ flex: 1, minWidth: 0, padding: '3px 8px 3px 16px' }}>
          {categoryTabs.map((c) => (
            <button key={c.id} type="button" aria-pressed={effectiveCategory === c.name} onClick={() => setActiveCategory(c.name)} style={kit.chip(effectiveCategory === c.name)}>
              {c.name}
            </button>
          ))}
        </div>
        <button type="button" style={kit.iconBtn} onClick={changeColumns} aria-label={tf('sales.columns', { n: columns === 3 ? 2 : 3 })}>
          <ColumnsIcon size={icon.button} />
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '2px 16px 16px' }}>
        {visibleProducts.length === 0 ? <EmptyState title={t('sales.noProducts')} subtitle={t('sales.noProductsHint')} /> : null}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(max(${columns === 3 ? 100 : 140}px, calc((100% - ${(columns - 1) * 10}px) / ${columns + 2})), 1fr))`, gap: 10 }}>
          {visibleProducts.map((p) => (
            <ProductCard key={p.id} product={withAvailability(p, reservations)} cartQty={qtyOfProductInCart(cart, p.id)} onClick={() => addToCart(p)} />
          ))}
        </div>
      </div>

      {!isCartEmpty && (
        <div style={S.bar}>
          {/* 點一下取消最後加入的一件，長按清空整台購物車 */}
          <button
            type="button" style={S.undo}
            onClick={clearLast}
            onPointerDown={(e) => { e.currentTarget._lp = setTimeout(clearAll, 600); }}
            onPointerUp={(e) => clearTimeout(e.currentTarget._lp)}
            onPointerLeave={(e) => clearTimeout(e.currentTarget._lp)}
            onContextMenu={(e) => { e.preventDefault(); clearAll(); }}
          >
            {t('sales.cancel')}
            <span style={{ ...kit.caption, display: 'block', fontSize: 12, lineHeight: 1.2 }}>{t('sales.cancelHint')}</span>
          </button>
          <Button variant="cta" size="lg" style={{ flex: 1, justifyContent: 'space-between', textAlign: 'left' }} onClick={() => setShowCheckout(true)}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>
              {tf('sales.checkoutCount', { n: totalQty })}
              {totals.totalDiscount > 0 ? <span style={{ display: 'block', fontSize: 13 }}>{t('sales.discountTotal')} −{price(totals.totalDiscount)}</span> : null}
            </span>
            <span style={{ fontSize: 22 }}>{price(totalAmount)}</span>
          </Button>
        </div>
      )}

      {bundlePicking && (
        <BundlePickerModal
          product={bundlePicking}
          products={products}
          cart={cart}
          getStock={getStock}
          onConfirm={confirmBundle}
          onClose={() => setBundlePicking(null)}
        />
      )}

      {showCheckout && (
        <CheckoutModal
          cart={cart}
          totals={totals}
          totalAmount={totalAmount}
          getMaxQty={getMaxQty}
          paymentMethods={paymentMethods}
          selectedPayment={selectedPayment}
          onSelectPayment={selectPayment}
          cashInput={cashInput}
          onCashInput={setCashInput}
          checkoutPhase={checkoutPhase}
          onCheckout={onCheckout}
          bonusesTriggered={bonusesTriggered}
          onInc={incQty}
          onDec={decQty}
          onRemove={removeFromCart}
          // 存檔中先不能返回：0.8 秒後會清空購物車，避免清掉下一位客人的商品
          onClose={() => { if (checkoutPhase === 'idle') setShowCheckout(false); }}
        />
      )}

      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
  );
}
