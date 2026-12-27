import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, TriangleAlert, Upload } from 'lucide-react';
import ProductCard from '../components/ProductCard.jsx';
import CartItemRow from '../components/CartItemRow.jsx';
import DiscountLines from '../components/DiscountLines.jsx';
import EmptyState from '../components/EmptyState.jsx';
import FilePickerButton from '../components/FilePickerButton.jsx';
import PaymentPanel from '../components/PaymentPanel.jsx';
import Segmented from '../components/Segmented.jsx';
import Sheet from '../components/Sheet.jsx';
import BundlePickerModal from '../components/BundlePickerModal.jsx';
import Toast from '../components/Toast.jsx';
import OrderFormSheet from '../components/OrderFormSheet.jsx';
import OnlineSalesPanel from '../components/OnlineSalesPanel.jsx';
import db, {
  createUUID, commitPreorderPickup, savePreorder, cancelPreorder, restorePreorder, importPreorders,
} from '../db.js';
import { boothEvents } from '../lib/events.js';
import {
  availableOf, buildReservations, listOverbooked, orderItemToTxItem, withAvailability,
} from '../lib/inventory.js';
import { txStockUsage } from '../lib/voidTx.js';
import { getDateKey, getTimeHMS } from '../lib/zonedTime.js';
import { pickDefaultPaymentId } from '../lib/cash.js';
import { useToast } from '../lib/useToast.js';
import { parsePreordersCsvText } from '../lib/csv.js';
import { t, tf } from '../i18n/t.js';
import { escapeCsvCell, readCsvFileWithEncoding, withBom } from '../lib/csvImport.js';
import { regionOf } from '../lib/region.js';
import { RegionContext, useRegion } from '../lib/useRegion.js';
import { calcCartTotals } from '../lib/promo.js';
import {
  addLine, setLineQty, removeLine, makeSingleLine, makeBundleLine,
  maxQtyForLine, qtyOfProductInCart, lineToTxItem, describeComponents,
} from '../lib/cart.js';
import Button from '../components/Button.jsx';
import { border, buttonVariants, icon, kit } from '../lib/uiPalette.js';

const STATUS_TAG = { pending: 'warn', collected: 'soft', cancelled: 'grey' };
const STATUS_TEXT = { pending: 'preorders.status.pending', collected: 'preorders.status.done', cancelled: 'preorders.status.cancelled' };

function contactLine(o) {
  return [o.phoneLast5 ? `${t('preorders.last5')} ${o.phoneLast5}` : '', o.orderId ? `#${o.orderId}` : ''].filter(Boolean).join('・');
}

function AlertBox({ title, lines, style }) {
  return (
    <div style={{ ...kit.notice('warn'), ...style }} role="alert">
      <div style={{ display: 'flex', gap: 8, fontWeight: 700 }}><TriangleAlert size={icon.button} style={{ flexShrink: 0, marginTop: 1 }} />{title}</div>
      {lines.map((line, i) => <div key={i} style={{ marginTop: 4 }}>{line}</div>)}
    </div>
  );
}

function isValidDexieKey(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (v instanceof Date) return !Number.isNaN(v.getTime());
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return true;
  if (Array.isArray(v)) return v.every((item) => isValidDexieKey(item));
  return false;
}

/** 取件抽屜最下面那塊：付清的直接取件，有尾款的先收款 */
function PickupFooter({ paid, picking, total, withAddOn, methods, payment, onSelectPayment, cashInput, onCashInput, onConfirm }) {
  const { price } = useRegion();
  if (paid) {
    return (
      <Button variant="cta" size="lg" block loading={picking} onClick={onConfirm}>
        {picking ? t('preorders.saving') : t('preorders.confirmA')}
      </Button>
    );
  }
  const isCash = !!payment?.isCash;
  const change = (Number(cashInput) || 0) - total;
  const short = isCash && change < 0;
  const label = short
    ? tf('sales.short', { amount: price(-change) })
    : isCash
      ? (change > 0 ? tf('preorders.finishChange', { amount: price(change) }) : t('preorders.finishExact'))
      : tf('preorders.finishPaid', { amount: price(total) });
  return (
    <>
      <div style={{ maxHeight: 'calc(100dvh - 210px)', overflowY: 'auto' }}>
        <div style={{ ...kit.split, alignItems: 'baseline', marginBottom: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>{withAddOn ? t('preorders.totalCollect') : t('preorders.balanceDueLabel')}</span>
          <b style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>{price(total)}</b>
        </div>
        <PaymentPanel methods={methods} selected={payment} onSelect={onSelectPayment} total={total} cashInput={cashInput} onCashInput={onCashInput} />
      </div>
      <Button
        variant="cta" size="lg" block loading={picking} disabled={!payment || total <= 0} aria-disabled={short}
        onClick={onConfirm}
        style={{ marginTop: 10, fontSize: 20, ...(short && !picking ? { ...buttonVariants.disabled, cursor: 'pointer' } : null) }}
      >
        {picking ? t('preorders.saving') : label}
      </Button>
    </>
  );
}

export default function Orders({ onOpenSettings }) {
  const [view, setView] = useState('preorders'); // preorders | online
  const [activeTab, setActiveTab] = useState('pending'); // all | pending | done | cancelled
  const [form, setForm] = useState(null); // null | { order: 要修改的單，或 null＝新增 }
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [preorderReload, setPreorderReload] = useState(0); // +1 → 重新讀預購單
  const [searchQuery, setSearchQuery] = useState('');

  const [products, setProducts] = useState([]);
  const [bonusRules, setBonusRules] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [preOrders, setPreOrders] = useState([]);
  const [allPreOrders, setAllPreOrders] = useState([]); // 所有場次的單，算保留量用
  const [allEvents, setAllEvents] = useState([]);

  const [importErrors, setImportErrors] = useState([]);
  const [importWarnings, setImportWarnings] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [activePreorderId, setActivePreorderId] = useState(null);
  const [pickupPaymentId, setPickupPaymentId] = useState(null);
  const [pickupCashInput, setPickupCashInput] = useState('0');

  // Add-on cart for B-type pickup（以 lineId 為鍵，見 src/lib/cart.js）
  const [addOnOpen, setAddOnOpen] = useState(false);
  const [addOnCart, setAddOnCart] = useState([]);
  const [bundlePicking, setBundlePicking] = useState(null);

  const pickingRef = useRef(false); // 擋連點：同一時間只處理一次取件
  const [picking, setPicking] = useState(false);

  const toast = useToast();

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const reservations = useMemo(() => buildReservations(allPreOrders, allEvents), [allPreOrders, allEvents]);
  const getStock = useCallback(
    (productId) => availableOf(productsById.get(productId), reservations),
    [productsById, reservations],
  );
  const overbooked = useMemo(() => listOverbooked(products, reservations), [products, reservations]);
  const bookingEvent = useMemo(() => events.find((e) => e.status === 'active') ?? null, [events]);

  const activePreorder = useMemo(
    () => preOrders.find((p) => p.id === activePreorderId) ?? null,
    [preOrders, activePreorderId],
  );
  // 這張單要給的數量，帳上庫存不夠的商品（仍可取件，但要提醒）
  const pickupShort = useMemo(() => {
    if (activePreorder?.status !== 'pending') return [];
    return [...txStockUsage(activePreorder)]
      .map(([id, need]) => ({ product: productsById.get(id), need }))
      .filter(({ product, need }) => typeof product?.stock === 'number' && product.stock < need);
  }, [activePreorder, productsById]);
  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );
  // 正在看的場次的幣別與時區；電商登記固定用台幣和台北時間
  const region = regionOf(view === 'online' ? null : selectedEvent);
  const { price } = region;

  const paymentForPickup = useMemo(
    () => paymentMethods.find((m) => m.id === pickupPaymentId) ?? null,
    [paymentMethods, pickupPaymentId],
  );

  // 加購清單也套用合購折扣（只算加購的品項）
  const addOnTotals = useMemo(() => calcCartTotals(addOnCart, bonusRules), [addOnCart, bonusRules]);
  const addOnTotal = addOnTotals.subtotal;

  async function getSelectedEventOrThrow() {
    const evts = await db.events.toArray();
    const evt = evts.find((e) => e?.id === selectedEventId && !e?.archived) ?? null;
    if (!evt || !isValidDexieKey(evt.id)) {
      throw new Error(t('preorders.selectEventShort'));
    }
    return evt;
  }

  async function loadAll() {
    const everyEvent = await db.events.orderBy('createdAt').toArray();
    setAllEvents(everyEvent);
    setAllPreOrders(await db.preOrders.toArray());
    const evts = boothEvents(everyEvent).filter((e) => !e.archived);
    setEvents(evts);
    setSelectedEventId((prev) => {
      if (prev && evts.some((e) => e.id === prev)) return prev;
      const activeEvt = evts.find((e) => e.status === 'active');
      return activeEvt?.id ?? null;
    });

    const p = (await db.products.toArray()).filter((x) => !x?.archived);
    setProducts(p);

    const rules = await db.bonusRules.orderBy('sortOrder').toArray();
    setBonusRules(rules);

    const pms = (await db.paymentMethods.toArray())
      .filter((x) => !!x?.enabled)
      .sort((a, b) => (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0));
    setPaymentMethods(pms);
    setPickupPaymentId((prev) => (prev && pms.some((m) => m.id === prev) ? prev : pickDefaultPaymentId(pms)));

    // 預購單交給下面的 effect 讀：這裡的 selectedEventId 可能還是舊值（第一次開啟時是 null），
    // 直接 setPreOrders 會在 effect 讀完之後把清單蓋成空的
    setPreorderReload((n) => n + 1);
  }

  // 只換這一頁看的場次，不會改「營業中」的場次（要改請到後台），避免現場銷售記到別場
  function viewEvent(eventId) {
    if (!eventId) return;
    closePickup();
    setSelectedEventId(eventId);
  }

  useEffect(() => {
    // 初次載入（非同步，不在 effect 內同步 setState）
    Promise.resolve().then(() => loadAll()).catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    // 切換場次或 loadAll 之後重新讀該場次的預購單；沒選場次就清空
    let alive = true;
    db.preOrders.toArray()
      .then((rows) => {
        if (!alive) return;
        setPreOrders(selectedEventId ? rows.filter((x) => x?.eventId === selectedEventId) : []);
      })
      .catch((e) => console.error(e));
    return () => { alive = false; };
  }, [selectedEventId, preorderReload]);

  const counts = useMemo(() => {
    const out = { all: preOrders.length, pending: 0, collected: 0, cancelled: 0 };
    for (const o of preOrders) out[o.status] = (out[o.status] ?? 0) + 1;
    return out;
  }, [preOrders]);

  const filteredPreOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    // 有輸入搜尋時找全部狀態：客人說訂過，卻因為已取件而找不到，會以為沒有這張單
    const base = activeTab === 'all' || q ? preOrders : preOrders.filter((o) => o.status === activeTab);
    if (!q) return base;
    return base.filter((o) => [o.buyerName, o.phoneLast5, o.orderId].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [activeTab, preOrders, searchQuery]);

  function openPickup(preOrder) {
    setActivePreorderId(preOrder.id);
    setConfirmingCancel(false);
    setPickupCashInput('0');
    setAddOnOpen(false);
    setAddOnCart([]);
    // 每位買家都從預設收款方式開始，避免沿用上一位的 LINE Pay
    setPickupPaymentId(pickDefaultPaymentId(paymentMethods));
  }

  function closePickup() {
    setActivePreorderId(null);
    setAddOnOpen(false);
    setAddOnCart([]);
    setPickupCashInput('0');
  }

  const pickupBalanceDue = activePreorder?.balanceDue ?? 0;
  const cashValue = parseInt(pickupCashInput, 10) || 0;

  const expectedTotalCollect = pickupBalanceDue + addOnTotal;
  const changeAmount = cashValue - expectedTotalCollect;
  const cashInsufficient = !!paymentForPickup?.isCash && changeAmount < 0;

  function addOnToCart(product) {
    if ((product.type ?? 'single') === 'bundle') {
      setBundlePicking(product);
      return;
    }
    setAddOnCart((prev) => addLine(prev, makeSingleLine(product), getStock));
  }

  function confirmAddOnBundle(components) {
    const product = bundlePicking;
    setBundlePicking(null);
    if (!product) return;
    setAddOnCart((prev) => addLine(prev, makeBundleLine(product, components), getStock));
  }

  function incAddOnQty(lineId) {
    setAddOnCart((prev) => {
      const line = prev.find((x) => x.lineId === lineId);
      return line ? setLineQty(prev, lineId, line.qty + 1, getStock) : prev;
    });
  }

  function decAddOnQty(lineId) {
    setAddOnCart((prev) => {
      const line = prev.find((x) => x.lineId === lineId);
      return line ? setLineQty(prev, lineId, line.qty - 1, getStock) : prev;
    });
  }

  function removeAddOn(lineId) {
    setAddOnCart((prev) => removeLine(prev, lineId));
  }

  async function importPreordersFromFile(file) {
    setImporting(true);
    setImportErrors([]);
    setImportWarnings([]);
    try {
      const { text } = await readCsvFileWithEncoding(file);
      // lookup: item_name => productId (needed only for stock deduction)
      const prodList = (await db.products.toArray()).filter((x) => !x?.archived);
      const normalizeName = (s) => String(s ?? '').replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim();
      const productByName = new Map();
      prodList.forEach((p) => {
        const key = normalizeName(p.name);
        if (key) productByName.set(key, p);
      });

      if (!selectedEventId) {
        setImportErrors([t('preorders.selectEventFirst')]);
        toast.show(t('preorders.selectEventFirst'), 'error');
        return;
      }
      const evt = await getSelectedEventOrThrow();

      const { preOrders, headerErrors, rowErrors, warnings } = parsePreordersCsvText(text, {
        productByName,
        eventId: evt.id,
        expectedEventId: evt.id,
        expectedEventName: evt.name,
      });

      if (headerErrors.length > 0) {
        setImportErrors(headerErrors);
        setImportWarnings(warnings);
        toast.show(headerErrors[0] ?? t('import.unreadable'));
        return;
      }

      if (rowErrors.length > 0) setImportErrors(rowErrors.slice(0, 50));
      if (warnings?.length) setImportWarnings(warnings.slice(0, 50));

      const list = (Array.isArray(preOrders) ? preOrders : []).map((order) => ({
        ...order,
        eventId: evt.id,
        totalPrice: parseInt(order.totalPrice, 10) || 0,
        depositPaid: parseInt(order.depositPaid, 10) || 0,
        balanceDue: parseInt(order.balanceDue, 10) || 0,
        items: (order.items ?? []).map((item) => ({
          ...item,
          unitPrice: parseInt(item.unitPrice, 10) || 0,
          qty: parseInt(item.qty, 10) || 0,
        })),
      }));
      const { fresh, same, changed } = await importPreorders(evt.id, list);
      await loadAll();

      if (changed.length > 0) {
        const names = changed.map((o) => (o.orderId ? `${o.buyerName}（${o.orderId}）` : o.buyerName)).join('、');
        setImportWarnings((prev) => [tf('preorders.importChanged', { n: changed.length, names }), ...prev]);
      }
      const skipped = same.length + changed.length;
      if (skipped > 0) {
        toast.show(tf('preorders.importSkipped', { added: fresh.length, skipped }));
      } else if (fresh.length > 0) {
        toast.show(tf('preorders.imported', { n: fresh.length }), 'success');
      }
    } catch (e) {
      console.error(e);
      const reason = e instanceof Error ? e.message : t('common.unknownError');
      setImportErrors([tf('import.failed', { reason })]);
      toast.show(tf('import.failed', { reason }));
    } finally {
      setImporting(false);
    }
  }

  /** 手動新增／修改預購單；失敗會丟出錯誤，由表單顯示 */
  async function submitPreorder(values, { allowOver }) {
    const evt = await getSelectedEventOrThrow();
    const editing = form?.order ?? null;
    await savePreorder({
      ...(editing ?? { id: createUUID(), bankLast5: null }),
      ...values,
      orderId: values.orderId || null,
      eventId: editing?.eventId ?? evt.id,
    }, { allowOver });
    setForm(null);
    toast.show(editing ? t('preorders.updated') : t('preorders.added'), 'success');
    await loadAll().catch((e) => console.error(e));
  }

  async function changePreorder(action, doneMsg) {
    try {
      await action(activePreorderId);
      toast.show(doneMsg, 'success');
      closePickup();
    } catch (e) {
      console.error(e);
      toast.show(e instanceof Error ? e.message : t('common.unknownError'), 'error');
    }
    await loadAll().catch((e) => console.error(e));
  }

  /** 取件共用外殼：擋連點、存檔失敗要說明（以前失敗時畫面完全沒反應） */
  async function runPickup(pickup, preOrder) {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    try {
      const done = await pickup(preOrder);
      if (!done) return;
      toast.show(tf('preorders.pickedUp', { name: preOrder.buyerName }), 'success');
      closePickup();
    } catch (e) {
      console.error(e);
      toast.show(`${t('preorders.pickupFailed')}：${e instanceof Error ? e.message : t('common.unknownError')}`, 'error');
    } finally {
      pickingRef.current = false;
      setPicking(false);
    }
    await loadAll().catch((e) => console.error(e));
  }

  // pickupA／pickupB：存檔成功回傳 true；條件不足回傳 false
  async function pickupA(preOrder) {
    if (!selectedEventId) {
      toast.show(t('preorders.selectEventShort'), 'error');
      return false;
    }
    const evt = await getSelectedEventOrThrow();
    const createdAt = Date.now();

    await commitPreorderPickup({
      id: createUUID(),
      eventId: evt.id,
      date: getDateKey(new Date(createdAt), regionOf(evt).timeZone),
      createdAt,
      time: getTimeHMS(new Date(createdAt), regionOf(evt).timeZone),
      type: 'preorder_pickup',
      preorderId: preOrder.id,
      items: (preOrder.items ?? []).map(orderItemToTxItem),
      subtotal: 0,
      payments: [{ methodId: null, methodName: t('tx.paidUpMethod'), amount: 0, isCash: false }],
      depositAlreadyPaid: preOrder.depositPaid ?? 0,
      bonusesTriggered: [],
      note: `${preOrder.buyerName}・${preOrder.orderId ?? preOrder.phoneLast5}`,
    });
    return true;
  }

  async function pickupB(preOrder) {
    if (!paymentForPickup) return false;

    // If cash, validate cash covers balance due + add-on
    if (paymentForPickup.isCash) {
      const n = parseInt(pickupCashInput, 10) || 0;
      if (n < expectedTotalCollect) return false;
    }

    if (!selectedEventId) {
      toast.show(t('preorders.selectEventShort'), 'error');
      return false;
    }
    const evt = await getSelectedEventOrThrow();
    const createdAt = Date.now();
    const { timeZone } = regionOf(evt);
    const dateKey = getDateKey(new Date(createdAt), timeZone);
    const time = getTimeHMS(new Date(createdAt), timeZone);

    const preorderTxItems = (preOrder.items ?? []).map(orderItemToTxItem);

    const addOnTxItems = (addOnCart ?? []).map(lineToTxItem);

    const preorderTotal = preOrder.balanceDue ?? 0;
    const addOnTotalLocal = addOnTotal;
    const addOnTotalsLocal = addOnTotals;

    const makePayment = (amount) => ({
      methodId: paymentForPickup.id,
      methodName: paymentForPickup.name,
      amount,
      isCash: paymentForPickup.isCash,
    });

    const preorderTx = {
      id: createUUID(),
      eventId: evt.id,
      date: dateKey,
      createdAt,
      time,
      type: 'preorder_pickup',
      preorderId: preOrder.id,
      items: preorderTxItems,
      subtotal: preorderTotal,
      payments: [makePayment(preorderTotal)],
      depositAlreadyPaid: preOrder.depositPaid ?? 0,
      bonusesTriggered: [],
      note: tf('tx.pickupNote', { buyerName: preOrder.buyerName, orderId: preOrder.orderId ?? preOrder.phoneLast5, price: regionOf(evt).price(preOrder.depositPaid) }),
    };

    // 加購是 0 元的商品也要記一筆，否則庫存扣了卻查不到、也不能作廢
    const addOnTx = addOnTxItems.length > 0 ? {
      id: createUUID(),
      eventId: evt.id,
      date: dateKey,
      createdAt,
      time,
      type: 'sale',
      preorderId: null,
      items: addOnTxItems,
      subtotal: addOnTotalLocal,
      grossAmount: addOnTotalsLocal.grossAmount,
      discounts: addOnTotalsLocal.discounts,
      discountApproximate: !!addOnTotalsLocal.approximate,
      payments: [makePayment(addOnTotalLocal)],
      depositAlreadyPaid: 0,
      bonusesTriggered: [],
      note: tf('tx.addOnNote', { orderId: preOrder.orderId ?? preOrder.phoneLast5 }),
    } : null;

    await commitPreorderPickup(preorderTx, addOnTx);
    return true;
  }

  function preorderItemsSummary(preOrder) {
    const items = preOrder.items ?? [];
    const parts = items.map((it) => `${it.productName}×${it.qty}`);
    return parts.join(' + ');
  }

  const preorderIsA = activePreorder && (activePreorder.balanceDue ?? 0) === 0;
  const pickupPending = activePreorder?.status === 'pending';

  function downloadPreorderTemplate() {
    const header = ['event_name', 'order_id', 'buyer_name', 'phone_last5', 'item_name', 'item_qty', 'unit_price', 'total_price', 'paid_amount'];
    const sampleEvent = escapeCsvCell(String(selectedEvent?.name ?? t('import.sampleEvent')));
    const sample = [
      tf('import.samplePreorder1', { sampleEvent }),
      tf('import.samplePreorder2', { sampleEvent }),
    ];
    const csv = [header.join(','), ...sample].join('\n');
    const blob = new Blob([withBom(csv)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'preorder_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderPreorders() {
    if (events.length === 0) {
      return (
        <EmptyState
          title={t('preorders.noEvent')} subtitle={t('preorders.noEventHint')}
          action={<Button variant="secondary" onClick={() => onOpenSettings('events')}>{t('sales.setEvent')}</Button>}
        />
      );
    }
    return (
      <>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="primary" style={{ flex: 1 }} disabled={!selectedEventId} leftIcon={<Plus size={icon.button} />} onClick={() => setForm({ order: null })}>
            {t('order.titleNew')}
          </Button>
          <Button variant="secondary" aria-expanded={importOpen} leftIcon={<Upload size={icon.button} />} onClick={() => setImportOpen((v) => !v)}>
            {t('preorders.importShort')}
          </Button>
        </div>

        {importOpen ? (
          <div style={{ ...kit.card, marginTop: 12 }}>
            <h2 style={kit.h2}>{t('preorders.importTitle')}</h2>
            <div style={{ ...kit.caption, margin: '4px 0 12px' }}>{t('preorders.csvHint')}</div>
            <FilePickerButton
              accept=".csv,text/csv" label={t('common.chooseCsv')} disabled={importing || !selectedEventId}
              onSelect={(f) => { importPreordersFromFile(f).catch((err) => console.error(err)); }}
            />
            <Button variant="secondary" size="sm" style={{ marginTop: 10 }} onClick={downloadPreorderTemplate}>{t('preorders.downloadTemplate')}</Button>
          </div>
        ) : null}
        {importErrors.length > 0 ? <AlertBox title={t('preorders.importErrors')} lines={importErrors} style={{ marginTop: 12 }} /> : null}
        {importWarnings.length > 0 ? <AlertBox title={t('preorders.importWarnings')} lines={importWarnings} style={{ marginTop: 12 }} /> : null}

        <select aria-label={t('reports.eventLabel')} value={selectedEventId ?? ''} onChange={(e) => viewEvent(e.target.value)} style={{ ...kit.input, marginTop: 12, fontWeight: 700 }}>
          {selectedEventId ? null : <option value="">{t('preorders.selectEvent')}</option>}
          {events.map((e) => <option key={e.id} value={e.id}>{e.name}（{e.date}）</option>)}
        </select>
        {selectedEvent && bookingEvent && bookingEvent.id !== selectedEvent.id ? (
          <div style={{ ...kit.caption, marginTop: 6 }}>{tf('preorders.viewingOther', { name: bookingEvent.name })}</div>
        ) : null}
        <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('preorders.search')} aria-label={t('preorders.search')} style={{ ...kit.input, marginTop: 8 }} />

        <div className="chips" style={{ margin: '10px -16px 0', padding: '3px 16px' }}>
          {['pending', 'collected', 'cancelled', 'all'].map((key) => (
            <button key={key} type="button" aria-pressed={activeTab === key && !searchQuery.trim()} onClick={() => { setActiveTab(key); setSearchQuery(''); }} style={kit.chip(activeTab === key && !searchQuery.trim())}>
              {key === 'all' ? t('preorders.filters.all') : t(STATUS_TEXT[key])} {counts[key]}
            </button>
          ))}
        </div>

        {filteredPreOrders.length === 0 ? (
          <EmptyState title={searchQuery.trim() ? t('preorders.notFound') : activeTab === 'pending' && counts.all > 0 ? t('preorders.allDone') : t('preorders.noData')} />
        ) : filteredPreOrders.map((o) => {
          const pending = o.status === 'pending';
          const due = o.balanceDue ?? 0;
          return (
            <div key={o.id} style={{ ...kit.row, cursor: 'pointer' }} onClick={() => openPickup(o)}>
              <div style={kit.split}>
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 17 }}>{o.buyerName}</b>
                  <div style={kit.caption}>{contactLine(o)}</div>
                </div>
                {pending
                  ? <div style={{ textAlign: 'right', fontWeight: 700, flexShrink: 0 }}>{due > 0 ? tf('preorders.dueShort', { amount: price(due) }) : <span style={kit.tag('soft')}>{t('preorders.paidA')}</span>}</div>
                  : <span style={kit.tag(STATUS_TAG[o.status])}>{t(STATUS_TEXT[o.status])}</span>}
              </div>
              <div style={{ ...kit.split, marginTop: 6 }}>
                <span style={{ minWidth: 0 }}>{preorderItemsSummary(o)}</span>
                <Button variant="secondary" size="sm" style={{ flexShrink: 0 }} aria-label={`${pending ? t('preorders.pickup') : t('preorders.view')} ${o.buyerName}`} onClick={(e) => { e.stopPropagation(); openPickup(o); }}>
                  {pending ? (due > 0 ? t('preorders.collectAndPickup') : t('preorders.pickup')) : t('preorders.view')}
                </Button>
              </div>
            </div>
          );
        })}
      </>
    );
  }

  return (
    <RegionContext.Provider value={region}>
    <div className="page">
      <Segmented
        value={view} onChange={setView} style={{ marginBottom: 12 }}
        items={[{ key: 'preorders', label: t('orders.viewPreorders') }, { key: 'online', label: t('orders.viewOnline') }]}
      />

      {overbooked.length > 0 ? (
        <AlertBox title={t('orders.overbookedTitle')} lines={[overbooked.map((x) => tf('orders.overbookedItem', { name: x.name, n: x.short })).join('、')]} style={{ marginBottom: 12 }} />
      ) : null}

      {view === 'online'
        ? <OnlineSalesPanel products={products} reservations={reservations} onChanged={loadAll} toast={toast} />
        : renderPreorders()}

      {activePreorder ? (
        <Sheet
          title={activePreorder.buyerName} subtitle={contactLine(activePreorder)} onClose={closePickup} closeDisabled={picking}
          backdropClose={addOnCart.length === 0} footer={pickupPending ? (
            <PickupFooter
              paid={preorderIsA} picking={picking} total={expectedTotalCollect} withAddOn={addOnTotal > 0}
              methods={paymentMethods} payment={paymentForPickup}
              onSelectPayment={(m) => { setPickupPaymentId(m.id); setPickupCashInput('0'); }}
              cashInput={pickupCashInput} onCashInput={setPickupCashInput}
              onConfirm={() => {
                if (preorderIsA) runPickup(pickupA, activePreorder);
                else if (cashInsufficient) toast.show(t('sales.cashShort'), 'error');
                else runPickup(pickupB, activePreorder);
              }}
            />
          ) : null}
        >
          <div style={{ ...kit.split, justifyContent: 'flex-start', gap: 8 }}>
            <span style={kit.tag(STATUS_TAG[activePreorder.status])}>{t(STATUS_TEXT[activePreorder.status])}</span>
            {preorderIsA && pickupPending ? <span style={kit.tag('soft')}>{t('preorders.paidA')}</span> : null}
          </div>
          {activePreorder.note ? <div style={{ ...kit.notice('info'), marginTop: 10 }}>{activePreorder.note}</div> : null}
          {pickupShort.length > 0 ? (
            <AlertBox
              title={t('preorders.pickupShortTitle')} style={{ marginTop: 10 }}
              lines={pickupShort.map(({ product, need }) => tf('preorders.pickupShort', { name: product.name, stock: product.stock, need }))}
            />
          ) : null}

          <div style={{ marginTop: 6 }}>
            {(activePreorder.items ?? []).map((it, idx) => (
              <div key={idx} style={{ ...kit.split, ...kit.row }}>
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 17 }}>{it.productName}</b>
                  {it.kind === 'bundle' ? <span style={{ ...kit.caption, display: 'block' }}>{describeComponents(it.components)}</span> : null}
                  <span style={{ ...kit.caption, display: 'block' }}>{price(it.unitPrice)}</span>
                </span>
                <b style={{ fontSize: 20, whiteSpace: 'nowrap' }}>× {it.qty}</b>
              </div>
            ))}
          </div>
          <div style={{ ...kit.split, padding: '10px 0' }}>
            <span style={kit.caption}>{tf('preorders.totalAndPaid', { total: price(activePreorder.totalPrice), paid: price(activePreorder.depositPaid) })}</span>
          </div>

          {activePreorder.status === 'collected' ? <div style={kit.notice('info')}>{t('preorders.collectedHint')}</div> : null}
          {activePreorder.status === 'cancelled' ? (
            <>
              <div style={kit.notice('info')}>{t('preorders.cancelledHint')}</div>
              <Button variant="secondary" block style={{ marginTop: 12 }} onClick={() => changePreorder(restorePreorder, t('preorders.restored'))}>{t('preorders.restore')}</Button>
            </>
          ) : null}

          {pickupPending && !preorderIsA ? (
            <div>
              <Button variant="secondary" block aria-expanded={addOnOpen} leftIcon={<Plus size={icon.button} />} onClick={() => setAddOnOpen((v) => !v)}>{t('preorders.addonButton')}</Button>
              {addOnCart.map((it) => (
                <CartItemRow
                  key={it.lineId} item={it} canInc={it.qty < maxQtyForLine(it, addOnCart, getStock)}
                  onInc={() => incAddOnQty(it.lineId)} onDec={() => decAddOnQty(it.lineId)} onRemove={() => removeAddOn(it.lineId)}
                />
              ))}
              <DiscountLines totals={addOnTotals} />
              {addOnOpen ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: 10, marginTop: 12 }}>
                  {products.map((p) => (
                    <ProductCard key={p.id} product={withAvailability(p, reservations)} cartQty={qtyOfProductInCart(addOnCart, p.id)} onClick={() => addOnToCart(p)} />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {pickupPending ? (
            confirmingCancel ? (
              <div style={{ ...kit.card, marginTop: 16, border: border.red }}>
                <b>{tf('preorders.cancelTitle', { name: activePreorder.buyerName })}</b>
                <div style={{ marginTop: 6 }}>
                  {t('preorders.cancelEffect')}
                  {(activePreorder.depositPaid ?? 0) > 0 ? <><br />{tf('preorders.cancelRefund', { amount: price(activePreorder.depositPaid) })}</> : null}
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                  <Button variant="secondary" style={{ flex: 1 }} onClick={() => setConfirmingCancel(false)}>{t('void.back')}</Button>
                  <Button variant="destructiveFilled" style={{ flex: 1 }} onClick={() => changePreorder(cancelPreorder, t('preorders.cancelled'))}>{t('preorders.cancelConfirm')}</Button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                <Button variant="secondary" size="sm" style={{ flex: 1 }} disabled={picking} onClick={() => { const order = activePreorder; closePickup(); setForm({ order }); }}>{t('preorders.edit')}</Button>
                <Button variant="destructive" size="sm" style={{ flex: 1 }} disabled={picking} onClick={() => setConfirmingCancel(true)}>{t('preorders.cancel')}</Button>
              </div>
            )
          ) : null}
        </Sheet>
      ) : null}

      {form ? (
        <OrderFormSheet
          mode="preorder"
          initial={form.order}
          today={getDateKey(new Date(), region.timeZone)}
          products={products}
          reservations={buildReservations(allPreOrders, allEvents, { excludeId: form.order?.id })}
          onSubmit={submitPreorder}
          onClose={() => setForm(null)}
        />
      ) : null}
      {bundlePicking ? (
        <BundlePickerModal
          product={bundlePicking}
          products={products}
          cart={addOnCart}
          getStock={getStock}
          onConfirm={confirmAddOnBundle}
          onClose={() => setBundlePicking(null)}
        />
      ) : null}
      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
    </RegionContext.Provider>
  );
}
