import { useEffect, useMemo, useState } from 'react';
import db, { voidTransaction, setEventCashFloat } from '../db.js';
import { getDateKey } from '../lib/zonedTime.js';
import { useToast } from '../lib/useToast.js';
import { t, tf } from '../i18n/t.js';
import { boothEvents, isOnlineEvent, ONLINE_EVENT_ID, sortEventsForSelect } from '../lib/events.js';
import { isVoided } from '../lib/voidTx.js';
import { buildSalesReport } from '../lib/salesReport.js';
import {
  PERIOD_ALL, dateKeysOf, inPeriod, isSingleDay, onlineTxsForPeriod, periodChoices, periodLabel, resolvePeriod,
} from '../lib/period.js';
import { exportSalesXlsx } from '../lib/exportXlsx.js';
import Toast from '../components/Toast.jsx';
import Button from '../components/Button.jsx';
import TxDetailList from '../components/TxDetailList.jsx';
import { CashCard, ProductStatsCard, TopProducts } from '../components/CloseoutCards.jsx';
import { border, icon, kit, ui } from '../lib/uiPalette.js';
import { regionOf } from '../lib/region.js';
import { RegionContext, useRegion } from '../lib/useRegion.js';
import { ChevronRight, Download } from 'lucide-react';

function CheckRow({ checked, onChange, label, hint }) {
  return (
    <label style={{ ...kit.check, marginTop: 10 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={kit.checkbox} />
      <span>{label}<span style={{ ...kit.caption, display: 'block' }}>{hint}</span></span>
    </label>
  );
}

function MoneyRow({ label, amount, count }) {
  const { price } = useRegion();
  return (
    <div style={{ ...kit.split, ...kit.row, padding: '10px 0' }}>
      <span>{label} <span style={kit.caption}>{tf('closeout.count', { n: count })}</span></span>
      <b style={{ fontSize: 17 }}>{price(amount)}</b>
    </div>
  );
}

function errorText(e) {
  return e instanceof Error ? e.message : t('common.unknownError');
}

export default function Reports() {
  const [transactions, setTransactions] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [pickedPeriod, setPickedPeriod] = useState(null); // null = 自動（今天或最新一天）
  const [includeOnline, setIncludeOnline] = useState(false);
  const [splitByCategory, setSplitByCategory] = useState(false);
  const [exporting, setExporting] = useState(false);

  const toast = useToast();

  async function loadData() {
    const [txs, evts, prods, cats] = await Promise.all([
      db.transactions.toArray(),
      db.events.toArray(),
      db.products.toArray(),
      db.categories.orderBy('sortOrder').toArray(),
    ]);
    setTransactions(txs);
    setEvents(evts);
    setProducts(prods);
    setCategories(cats);
    const active = evts.find((e) => e.status === 'active');
    setSelectedEventId((prev) => prev ?? (active?.id ?? boothEvents(evts)[0]?.id ?? null));
  }

  useEffect(() => {
    // 初次載入（非同步，不在 effect 內同步 setState）
    Promise.resolve().then(() => loadData()).catch((e) => console.error(e));
  }, []);

  const selectedEvent = useMemo(() => events.find((e) => e.id === selectedEventId) ?? null, [events, selectedEventId]);
  const region = regionOf(selectedEvent); // 正在看的場次，不一定是營業中的那一場
  const { price } = region;
  const readOnly = !!selectedEvent?.archived;
  const isOnline = isOnlineEvent(selectedEvent); // 電商銷售：沒有錢箱，主數字改成電商合計

  const eventTxs = useMemo(
    () => (selectedEventId ? transactions.filter((tx) => tx.eventId === selectedEventId) : transactions),
    [transactions, selectedEventId],
  );
  const dateKeys = useMemo(() => dateKeysOf(eventTxs), [eventTxs]);
  const choices = useMemo(() => periodChoices(dateKeys, { withMonths: isOnline }), [dateKeys, isOnline]);
  // 在 render 時算出來，不用 effect 裡 setState，不會有收斂問題
  const period = resolvePeriod(pickedPeriod, choices, dateKeys, getDateKey(new Date(), region.timeZone));
  const singleDay = isSingleDay(period);

  // 幣別不同的錢不能加在一起，這時不提供「電商也一起算」
  const sameCurrency = regionOf(events.find(isOnlineEvent)).currency === region.currency;
  const onlineTxs = useMemo(() => {
    if (isOnline || !selectedEventId || !sameCurrency) return [];
    return onlineTxsForPeriod(transactions.filter((tx) => tx.eventId === ONLINE_EVENT_ID), period, dateKeys);
  }, [transactions, isOnline, selectedEventId, sameCurrency, period, dateKeys]);
  const onlineCount = onlineTxs.filter((tx) => !isVoided(tx)).length;
  const withOnline = includeOnline && onlineCount > 0;

  const report = useMemo(
    () => buildSalesReport({ period, transactions: withOnline ? [...eventTxs, ...onlineTxs] : eventTxs, products, categories, price }),
    [period, withOnline, eventTxs, onlineTxs, products, categories, price],
  );
  const { onsite, offsite } = report;
  const cashFloat = selectedEvent?.cashFloats?.[period] ?? null;

  async function onSaveCashFloat(amount) {
    if (!selectedEventId || readOnly || !singleDay) return;
    try {
      await setEventCashFloat(selectedEventId, period, amount);
      toast.show(t('closeout.floatSaved'), 'success');
      await loadData();
    } catch (e) {
      console.error(e);
      toast.show(`${t('closeout.floatFailed')}：${errorText(e)}`, 'error');
    }
  }

  const canExport = report.txs.length > 0 && !exporting;

  async function onExportXlsx() {
    if (!canExport) return;
    setExporting(true);
    try {
      toast.show(await exportSalesXlsx(report, { eventName: selectedEvent?.name, region, categories, splitByCategory }), 'success');
    } catch (e) {
      console.error(e);
      toast.show(`${t('reports.exportFailed')}：${errorText(e)}`, 'error');
    } finally {
      setExporting(false);
    }
  }

  async function onVoidTx(tx, reason) {
    if (readOnly) {
      toast.show(t('void.readOnly'), 'error');
      return;
    }
    try {
      const { preorderReset } = await voidTransaction(tx.id, { reason });
      toast.show(preorderReset ? t('void.donePreorder') : tf('void.done', { no: tx.receiptNo ?? '—' }), 'success');
    } catch (e) {
      console.error(e);
      toast.show(`${t('void.failed')}：${errorText(e)}`, 'error');
    }
    await loadData();
  }

  function periodOptionLabel(value) {
    if (value === PERIOD_ALL) return dateKeys.length > 0 ? tf('reports.periodAll', { n: dateKeys.length }) : t('reports.periodAllEmpty');
    const n = eventTxs.filter((tx) => inPeriod(tx.date, value) && !isVoided(tx)).length;
    return tf('reports.periodOption', { label: isSingleDay(value) ? value.slice(5).replace('-', '/') : periodLabel(value), n });
  }
  // 今天還沒有交易時，今天不在清單裡，但仍然是目前選到的日期
  const options = choices.includes(period) ? choices : [...choices, period];

  return (
    <RegionContext.Provider value={region}>
    <div className="page">
      {/* 看哪個場次、哪一天 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <label style={{ ...kit.label, minWidth: 0 }}>
          {t('reports.eventLabel')}
          <select value={selectedEventId ?? ''} onChange={(e) => setSelectedEventId(e.target.value)} style={kit.input}>
            {events.length === 0 ? <option value="">{t('reports.noEvent')}</option> : null}
            {sortEventsForSelect(events).map((e) => (
              <option key={e.id} value={e.id}>{e.archived ? t('reports.archivedPrefix') : ''}{e.name}</option>
            ))}
          </select>
        </label>
        <label style={{ ...kit.label, minWidth: 0 }}>
          {t('reports.periodLabel')}
          <select value={period} onChange={(e) => setPickedPeriod(e.target.value)} style={kit.input}>
            {options.map((v) => <option key={v} value={v}>{periodOptionLabel(v)}</option>)}
          </select>
        </label>
      </div>
      {readOnly ? <div style={{ ...kit.caption, marginTop: 8 }}>{t('reports.archivedNote')}</div> : null}
      {onlineCount > 0 ? (
        <CheckRow checked={includeOnline} onChange={setIncludeOnline} label={tf('reports.includeOnline', { n: onlineCount })} hint={t('reports.includeOnlineHint')} />
      ) : null}

      {/* 主數字：現場收到的錢（電商銷售則是電商合計） */}
      <section style={{ marginTop: 14, padding: 18, borderRadius: 16, background: ui.green, color: ui.white }}>
        <div style={{ fontWeight: 500 }}>{isOnline ? tf('reports.onlineTotal', { n: offsite.onlineCount }) : t('reports.onsiteTotal')}・{periodLabel(period)}</div>
        <div style={{ fontSize: 42, fontWeight: 800, lineHeight: 1.15, wordBreak: 'break-all' }}>{price(isOnline ? offsite.onlineTotal : onsite.total)}</div>
        {isOnline ? null : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 20px', marginTop: 6 }}>
            <span>{t('reports.saleTotal')} <b>{price(onsite.saleTotal)}</b></span>
            <span>{t('reports.balanceTotal')} <b>{price(onsite.balanceTotal)}</b></span>
          </div>
        )}
      </section>

      {isOnline ? null : (
        <CashCard
          key={`${selectedEventId ?? ''}|${period}|${cashFloat ?? ''}`}
          report={report} showDrawer={singleDay} cashFloat={cashFloat} onSaveCashFloat={onSaveCashFloat} readOnly={!selectedEventId || readOnly}
        />
      )}

      {/* 場外已收＋總銷售額 */}
      <section style={{ marginTop: 28 }}>
        {offsite.count > 0 ? (
          <>
            <h2 style={kit.h2}>{t('reports.offsiteTitle')}</h2>
            <div style={kit.caption}>{t('reports.offsiteHint')}</div>
            {offsite.preorderCount > 0 ? <MoneyRow label={t('reports.preorderPaid')} amount={offsite.preorderPaid} count={offsite.preorderCount} /> : null}
            {offsite.platforms.map((p) => <MoneyRow key={p.name} label={tf('reports.platform', { name: p.name })} amount={p.amount} count={p.count} />)}
          </>
        ) : null}
        <div style={{ ...kit.split, alignItems: 'baseline', marginTop: 10 }}>
          <h2 style={kit.h2}>{t('reports.grandTotal')}</h2>
          <b style={{ fontSize: 28, fontWeight: 800 }}>{price(report.total)}</b>
        </div>
        {report.mismatches.length > 0 ? (
          <div style={{ ...kit.caption, marginTop: 4 }}>{tf('reports.mismatch', { n: report.mismatches.length, amount: price(report.mismatchTotal) })}</div>
        ) : null}
      </section>

      {/* 多天時：每天小計，點一下看那一天 */}
      {!singleDay && report.days.length > 1 ? (
        <section style={{ marginTop: 28 }}>
          <h2 style={kit.h2}>{t('reports.daysTitle')}</h2>
          {report.days.map((d) => (
            <button
              key={d.date} type="button" disabled={!dateKeys.includes(d.date)} onClick={() => setPickedPeriod(d.date)}
              style={{ ...kit.split, width: '100%', minHeight: 56, padding: '8px 0', border: 'none', borderBottom: border.line, background: 'transparent', color: ui.ink, textAlign: 'left', cursor: 'pointer' }}
            >
              <span>
                <b style={{ fontSize: 16 }}>{d.date}</b>
                <span style={{ ...kit.caption, display: 'block' }}>{tf('reports.dayRow', { onsite: price(d.onsite), offsite: price(d.offsite), n: d.count })}</span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}><b style={{ fontSize: 17 }}>{price(d.total)}</b><ChevronRight size={icon.button} /></span>
            </button>
          ))}
        </section>
      ) : null}

      <TopProducts report={report} />
      <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
        <ProductStatsCard report={report} />
        <TxDetailList transactions={report.txs} showDate={!singleDay} onVoid={onVoidTx} readOnly={readOnly} />
      </div>

      <div style={{ marginTop: 24 }}>
        <Button variant="cta" size="lg" block disabled={!canExport} loading={exporting} onClick={onExportXlsx} leftIcon={<Download size={icon.button} />}>
          {exporting ? t('reports.exporting') : `${t('reports.export')}（${periodLabel(period)}）`}
        </Button>
        <CheckRow checked={splitByCategory} onChange={setSplitByCategory} label={t('reports.splitByCategory')} hint={t('reports.splitByCategoryHint')} />
      </div>

      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
    </RegionContext.Provider>
  );
}
