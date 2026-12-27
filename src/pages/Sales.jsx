import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProductCard from '../components/ProductCard.jsx';
import CheckoutModal from '../components/CheckoutModal.jsx';
import BundlePickerModal from '../components/BundlePickerModal.jsx';
import Toast from '../components/Toast.jsx';
import db, { createUUID, commitSaleTx } from '../db.js';
import { evalBonuses } from '../lib/bonuses.js';
import { calcCartTotals } from '../lib/promo.js';
import {
  addLine, setLineQty, removeLine, makeSingleLine, makeBundleLine,
  maxQtyForLine, qtyOfProductInCart, lineToTxItem, remainingStock,
} from '../lib/cart.js';
import { STOCK_SHORT, availableOf, describeBuyers, reservedQtyOf, withAvailability } from '../lib/inventory.js';
import { generateUniqueReceiptNo } from '../lib/receipt.js';
import { getTaipeiDateKey, getTaipeiTimeHMS } from '../lib/dateTaipei.js';
import { pickDefaultPaymentId } from '../lib/cash.js';
import { useToast } from '../lib/useToast.js';
import { getString } from '../lib/strings.js';
import { t, tf } from '../i18n/t.js';
import { ui, border, shadow, checkoutCta } from '../lib/uiPalette.js';

const styles = {
  page: {
    height: '100%', // 可用高度由 App.jsx 的 contentFit 決定，不寫死頁首高度
    background: 'transparent', fontFamily: 'inherit',
    color: ui.ink, display: 'flex', flexDirection: 'column',
    gap: 14, overflow: 'hidden', position: 'relative',
  },
  // 場次提示：白底黑框小標籤；未設定時改杏色提醒
  eventTag: (ok) => ({
    display: 'inline-flex', alignItems: 'center', gap: 6,
    fontSize: 12, fontWeight: 700, color: ui.ink,
    padding: '5px 10px', borderRadius: 999,
    border: border.solidSm,
    background: ok ? ui.white : ui.apricot,
    alignSelf: 'flex-start',
  }),
  categoryRow: {
    display: 'flex',
    gap: 8,
    padding: '2px 6px 10px 2px', // 右／下留給硬陰影
    borderBottom: `2px solid ${ui.ink}`,
    marginBottom: 4,
    overflowX: 'auto',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    WebkitOverflowScrolling: 'touch',
    flexShrink: 0,
  },
  // 類別 chip：圓角 pill、黑框、選中杏色
  categoryPill: (active) => ({
    flex: '0 0 auto',
    minWidth: 72,
    height: 36,
    padding: '0 16px',
    borderRadius: 999,
    fontWeight: 700,
    fontSize: 13,
    border: border.solidSm,
    backgroundColor: active ? ui.apricot : ui.white,
    color: ui.ink,
    cursor: 'pointer',
    boxShadow: active ? shadow.sm : 'none',
    transition: 'background 0.15s ease',
    whiteSpace: 'nowrap',
  }),
  productListContainer: { flexGrow: 1, overflowY: 'auto', padding: '2px 6px 14px 2px', minHeight: 0 },
  productGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 },
  stickyBar: { display: 'flex', gap: 12, padding: '10px 8px 8px 0', flexShrink: 0 },
  cancelBtn: {
    flex: '0 0 auto', padding: '10px 16px', borderRadius: 10, minHeight: 44,
    border: border.dashed,
    background: ui.white,
    fontWeight: 700, fontSize: 13, color: ui.ink,
    cursor: 'pointer', lineHeight: 1.3, textAlign: 'center',
    boxShadow: shadow.sm,
  },
  // 總額按鈕＝結帳 CTA：橘色實色、shadow-lg、20px／800
  totalBtn: {
    flex: 1, padding: '12px 20px', borderRadius: 10, minHeight: 44,
    background: checkoutCta.background,
    border: checkoutCta.border,
    color: checkoutCta.color, fontWeight: checkoutCta.fontWeight, fontSize: checkoutCta.fontSize,
    boxShadow: checkoutCta.shadow,
    cursor: 'pointer', letterSpacing: '-0.01em',
  },
  // 結帳後的贈品提醒：杏色大色塊，按「已送」才收起（或開始點下一位客人的商品）
  giftBanner: {
    display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
    padding: '10px 12px', borderRadius: 12,
    background: ui.apricot, border: border.solid, boxShadow: shadow.sm, color: ui.ink,
  },
  giftDoneBtn: {
    flex: '0 0 auto', minHeight: 44, padding: '0 14px', borderRadius: 10,
    border: border.solid, background: ui.white, color: ui.ink,
    fontWeight: 800, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer',
  },
};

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

export default function Sales({ products = [], categories = [], reservations, refreshProducts }) {
  const topRef = useRef(null);

  const [activeCategory, setActiveCategory] = useState('全部');
  const [cart, setCart] = useState([]); // 以 lineId 為鍵，見 src/lib/cart.js
  const [bundlePicking, setBundlePicking] = useState(null); // 正在選款的套組商品

  const [bonusRules, setBonusRules] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [selectedPaymentId, setSelectedPaymentId] = useState(null);
  const [activeEventName, setActiveEventName] = useState('');

  const [cashInput, setCashInput] = useState('0');
  const [checkoutPhase, setCheckoutPhase] = useState('idle'); // idle | processing | done
  const [showCheckout, setShowCheckout] = useState(false);
  const [giftReminder, setGiftReminder] = useState(null); // { receiptNo, gifts: string[] }
  const committingRef = useRef(false); // 擋連點：同一時間只允許一筆結帳
  const toast = useToast();

  useEffect(() => {
    async function load() {
      await refreshProducts?.();

      const rules = await db.bonusRules.orderBy('sortOrder').toArray();
      setBonusRules(rules);

      const allPaymentMethods = await db.paymentMethods.toArray();
      const pms = allPaymentMethods
        .filter((m) => !!m.enabled)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      setPaymentMethods(pms);
      // 付款方式清單變動時，選到的付款方式若已不存在就退回預設
      setSelectedPaymentId((prev) => (prev && pms.some((m) => m.id === prev) ? prev : pickDefaultPaymentId(pms)));

      const allEvents = await db.events.toArray();
      const activeEvent = allEvents.find((e) => e.status === 'active' && !e.archived) ?? null;
      setActiveEventName(activeEvent?.name ?? '');
    }
    load().catch((e) => console.error(e));
  }, [refreshProducts]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // 收銀台一律用「可賣量」（在庫 − 未取件預購保留），不是在庫
  const getStock = useCallback(
    (productId) => availableOf(productsById.get(productId), reservations),
    [productsById, reservations],
  );

  const categoryTabs = useMemo(() => {
    const normalized = categories.length > 0
      ? categories.map((c) => (typeof c === 'string' ? { id: c, name: c } : c))
      : [{ id: '全部', name: '全部' }];
    const hasUncategorized = products.some((p) => isUncategorizedCategory(p.category) && !(Array.isArray(p.categoryIds) && p.categoryIds.length > 0));
    if (hasUncategorized && !normalized.some((c) => c.name === '未分類')) {
      return [...normalized, { id: '未分類', name: '未分類' }];
    }
    return normalized;
  }, [categories, products]);

  // 選到的類別被刪掉時退回「全部」：在 render 時決定，不用 effect 裡 setState
  const effectiveCategory = useMemo(() => {
    if (activeCategory === '全部') return activeCategory;
    return categoryTabs.some((c) => c.name === activeCategory) ? activeCategory : '全部';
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
    if (effectiveCategory === '未分類') {
      filtered = sellingProducts.filter(
        (p) =>
          isUncategorizedCategory(p.category) &&
          !(Array.isArray(p.categoryIds) && p.categoryIds.length > 0),
      );
    } else if (effectiveCategory !== '全部') {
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

  function pressDigit(n) {
    setCashInput((prev) => (prev === '0' ? String(n) : `${prev}${n}`));
  }

  function pressBackspace() {
    setCashInput((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
  }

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

  function clearAll() {
    setCart([]);
    setCashInput('0');
  }

  function pressDoubleZero() {
    setCashInput((prev) => (prev === '0' ? '0' : `${prev}00`));
  }

  function setQuickCash(amount) {
    setCashInput(String(amount));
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
        ? tf('sales.reservedToast', { name: product.name, n: reserved, who: describeBuyers(product.id, reservations) })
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
    const taipeiDate = getTaipeiDateKey(new Date(createdAt));
    const time = getTaipeiTimeHMS(new Date(createdAt));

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
      date: taipeiDate,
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
        toast.show(getString('S11'), 'error');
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
        topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const doneMsg = `${getString('A2')}${receiptNo}`;
        toast.show(change > 0 ? `${doneMsg}｜${tf('sales.toastChange', { amount: change })}` : doneMsg, 'success');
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

  const checkoutDisabled =
    checkoutPhase !== 'idle' || totalAmount <= 0;

  const cashInsufficient = !!selectedPayment?.isCash && cashValue < totalAmount;
  const isCartEmpty = cart.length === 0;
  const totalQty = useMemo(() => cart.reduce((s, it) => s + it.qty, 0), [cart]);

  return (
    <div style={styles.page}>
      <div ref={topRef} className="topRef" />

      <div style={styles.eventTag(!!activeEventName)}>
        {activeEventName ? `📍 ${activeEventName}` : t('sales.noEventTag')}
      </div>

      {giftReminder ? (
        <div style={styles.giftBanner} role="alert">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800 }}>
              {tf('sales.giftReminderTitle', { no: giftReminder.receiptNo })}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.35, marginTop: 2, wordBreak: 'break-word' }}>
              {giftReminder.gifts.join('、')}
            </div>
          </div>
          <button type="button" style={styles.giftDoneBtn} onClick={() => setGiftReminder(null)}>
            {t('sales.giftDone')}
          </button>
        </div>
      ) : null}

      <div style={styles.categoryRow}>
        {categoryTabs.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setActiveCategory(c.name)}
            style={styles.categoryPill(effectiveCategory === c.name)}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div style={styles.productListContainer}>
        <div style={styles.productGrid}>
          {visibleProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={withAvailability(p, reservations)}
              cartQty={qtyOfProductInCart(cart, p.id)}
              onClick={() => addToCart(p)}
            />
          ))}
        </div>
      </div>

      {!isCartEmpty && (
        <div style={styles.stickyBar}>
          <button
            type="button"
            style={styles.cancelBtn}
            onClick={clearLast}
            onPointerDown={(e) => {
              const tid = setTimeout(() => clearAll(), 600);
              e.currentTarget._lp = tid;
            }}
            onPointerUp={(e) => clearTimeout(e.currentTarget._lp)}
            onPointerLeave={(e) => clearTimeout(e.currentTarget._lp)}
            onContextMenu={(e) => { e.preventDefault(); clearAll(); }}
          >
            {t('sales.cancel')}
            <span style={{ display: 'block', fontSize: 10, color: ui.muted, marginTop: 2 }}>
              {t('sales.cancelHint')}
            </span>
          </button>
          <button
            type="button"
            style={styles.totalBtn}
            onClick={() => setShowCheckout(true)}
          >
            [{totalQty} 件]{' '}NT${totalAmount}
            {totals.totalDiscount > 0 ? (
              <span style={{ display: 'block', fontSize: 12, fontWeight: 700, marginTop: 2 }}>
                🏷️ {t('sales.discountTotal')} −NT${totals.totalDiscount}
              </span>
            ) : null}
          </button>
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
          onQuickCash={setQuickCash}
          cashValue={cashValue}
          changeAmount={changeAmount}
          checkoutPhase={checkoutPhase}
          onCheckout={onCheckout}
          checkoutDisabled={checkoutDisabled}
          cashInsufficient={cashInsufficient}
          bonusesTriggered={bonusesTriggered}
          onInc={incQty}
          onDec={decQty}
          onRemove={removeFromCart}
          pressDigit={pressDigit}
          pressDoubleZero={pressDoubleZero}
          pressBackspace={pressBackspace}
          // 存檔中先不能返回：0.8 秒後會清空購物車，避免清掉下一位客人的商品
          onClose={() => { if (checkoutPhase === 'idle') setShowCheckout(false); }}
        />
      )}

      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
  );
}
