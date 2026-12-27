import { useEffect, useMemo, useState } from 'react';
import db, { voidTransaction, setEventCashFloat } from '../db.js';
import { getTaipeiDateKey } from '../lib/dateTaipei.js';
import { useToast } from '../lib/useToast.js';
import { t, tf } from '../i18n/t.js';
import { boothEvents, eventOptionLabel, isOnlineEvent, ONLINE_EVENT_ID, sortEventsForSelect } from '../lib/events.js';
import { isVoided } from '../lib/voidTx.js';
import { buildSalesReport } from '../lib/salesReport.js';
import {
  PERIOD_ALL, dateKeysOf, inPeriod, isSingleDay, onlineTxsForPeriod, periodChoices, periodLabel, resolvePeriod,
} from '../lib/period.js';
import { buildRevenueCsvForEventDate, downloadCsvFiles } from '../lib/reporting.js';
import { exportSalesXlsx } from '../lib/exportXlsx.js';
import Toast from '../components/Toast.jsx';
import Button from '../components/Button.jsx';
import TxDetailList from '../components/TxDetailList.jsx';
import { CashCard, ProductStatsCard } from '../components/CloseoutCards.jsx';
import { ui, border, shadow, surface } from '../lib/uiPalette.js';
import { Download } from 'lucide-react';

const styles = {
  h1: { fontWeight: 800, fontSize: 28, color: ui.ink, letterSpacing: '-0.01em', lineHeight: 1.1 },
  h1Bar: { width: 48, height: 6, background: ui.orange, border: border.solidSm, marginTop: 8 },
  caption: { color: ui.muted, fontWeight: 600, fontSize: 12 },
  label: { display: 'block', fontWeight: 800, fontSize: 14, color: ui.ink },
  select: {
    width: '100%',
    marginTop: 8,
    borderRadius: 10,
    padding: '12px 14px',
    minHeight: 44,
    backgroundColor: ui.white,
    border: border.solidSm,
    fontWeight: 700,
    fontSize: 15,
    color: ui.ink,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  },
  archived: {
    marginTop: 10, display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '6px 10px',
    border: border.solidSm, backgroundColor: ui.mint, color: ui.ink, fontSize: 12, fontWeight: 700,
  },
  // 主數字：橘色色塊卡片＋ Display 字級
  heroCard: { ...surface.card, background: ui.orange, padding: 16 },
  display: { fontSize: 40, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1, color: ui.ink, marginTop: 6, wordBreak: 'break-all' },
  card: { ...surface.card, boxShadow: shadow.sm, padding: 16 },
  cardTitle: { fontWeight: 800, fontSize: 18, color: ui.ink },
  metricValue: { fontSize: 22, fontWeight: 800, color: ui.ink, letterSpacing: '-0.01em', marginTop: 4 },
  moneyRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8,
    padding: '8px 0', borderBottom: `1px solid ${ui.lineSoft}`,
  },
  dayBtn: {
    width: '100%', textAlign: 'left', padding: '10px 0', minHeight: 44, border: 'none',
    borderBottom: `1px solid ${ui.lineSoft}`, background: 'transparent', color: ui.ink, cursor: 'pointer', fontFamily: 'inherit',
  },
  check: { display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, marginTop: 10, cursor: 'pointer' },
  checkbox: { width: 22, height: 22, flexShrink: 0, accentColor: ui.ink, margin: 0 },
  csvLink: {
    display: 'block', width: '100%', marginTop: 10, minHeight: 44,
    background: 'transparent', border: 'none', color: ui.muted,
    fontWeight: 600, fontSize: 12, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit',
  },
};

function CheckRow({ checked, onChange, label, hint }) {
  return (
    <label style={styles.check}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={styles.checkbox} />
      <span>
        <span style={{ fontWeight: 700, fontSize: 14 }}>{label}</span>
        <span style={{ ...styles.caption, display: 'block' }}>{hint}</span>
      </span>
    </label>
  );
}

function MoneyRow({ label, amount, count }) {
  return (
    <div style={styles.moneyRow}>
      <div>
        <span style={{ fontWeight: 700, fontSize: 15 }}>{label}</span>
        <span style={{ ...styles.caption, marginLeft: 6 }}>{tf('closeout.count', { n: count })}</span>
      </div>
      <div style={{ fontWeight: 800, fontSize: 17, whiteSpace: 'nowrap' }}>NT${amount}</div>
    </div>
  );
}

function errorText(e) {
  return e instanceof Error ? e.message : '未知錯誤';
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
  const readOnly = !!selectedEvent?.archived;
  const isOnline = isOnlineEvent(selectedEvent); // 電商銷售：沒有錢箱，主數字改成電商合計

  const eventTxs = useMemo(
    () => (selectedEventId ? transactions.filter((tx) => tx.eventId === selectedEventId) : transactions),
    [transactions, selectedEventId],
  );
  const dateKeys = useMemo(() => dateKeysOf(eventTxs), [eventTxs]);
  const choices = useMemo(() => periodChoices(dateKeys, { withMonths: isOnline }), [dateKeys, isOnline]);
  // 在 render 時算出來，不用 effect 裡 setState，不會有收斂問題
  const period = resolvePeriod(pickedPeriod, choices, dateKeys, getTaipeiDateKey(new Date()));
  const singleDay = isSingleDay(period);

  const onlineTxs = useMemo(() => {
    if (isOnline || !selectedEventId) return [];
    return onlineTxsForPeriod(transactions.filter((tx) => tx.eventId === ONLINE_EVENT_ID), period, dateKeys);
  }, [transactions, isOnline, selectedEventId, period, dateKeys]);
  const onlineCount = onlineTxs.filter((tx) => !isVoided(tx)).length;
  const withOnline = includeOnline && onlineCount > 0;

  const report = useMemo(
    () => buildSalesReport({ period, transactions: withOnline ? [...eventTxs, ...onlineTxs] : eventTxs, products, categories }),
    [period, withOnline, eventTxs, onlineTxs, products, categories],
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
      toast.show(await exportSalesXlsx(report, { eventName: selectedEvent?.name, categories, splitByCategory }), 'success');
    } catch (e) {
      console.error(e);
      toast.show(`${t('reports.exportFailed')}：${errorText(e)}`, 'error');
    } finally {
      setExporting(false);
    }
  }

  function onExportCsv() {
    const { files } = buildRevenueCsvForEventDate({ eventName: selectedEvent?.name, dateKey: period, transactions: report.txs });
    downloadCsvFiles(files).catch((e) => console.error(e));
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
    return tf('reports.periodOption', { label: periodLabel(value), n });
  }
  // 今天還沒有交易時，今天不在清單裡，但仍然是目前選到的日期
  const options = choices.includes(period) ? choices : [...choices, period];

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'transparent', paddingBottom: 40, fontFamily: 'inherit', color: ui.ink }}>
      <div style={{ padding: '0 2px 20px' }}>
        <div style={styles.h1}>{t('reports.title')}</div>
        <div style={styles.h1Bar} />
        <div style={{ ...styles.caption, marginTop: 8 }}>{t('reports.subtitle')}</div>

        {/* 看哪個場次、哪一天 */}
        <div style={{ marginTop: 20 }}>
          <label style={styles.label}>
            {t('reports.eventLabel')}
            <select value={selectedEventId ?? ''} onChange={(e) => setSelectedEventId(e.target.value)} style={styles.select}>
              {events.length === 0 ? <option value="">{t('reports.noEvent')}</option> : null}
              {sortEventsForSelect(events).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.archived ? t('reports.archivedPrefix') : ''}{eventOptionLabel(e)}
                </option>
              ))}
            </select>
          </label>
          {readOnly ? <div style={styles.archived}>{t('reports.archivedNote')}</div> : null}
          <label style={{ ...styles.label, marginTop: 14 }}>
            {t('reports.periodLabel')}
            <select value={period} onChange={(e) => setPickedPeriod(e.target.value)} style={styles.select}>
              {options.map((v) => <option key={v} value={v}>{periodOptionLabel(v)}</option>)}
            </select>
          </label>
          {onlineCount > 0 ? (
            <CheckRow checked={includeOnline} onChange={setIncludeOnline} label={tf('reports.includeOnline', { n: onlineCount })} hint={t('reports.includeOnlineHint')} />
          ) : null}
        </div>

        {/* 主數字：現場收到的錢（電商銷售則是電商合計） */}
        <div style={{ marginTop: 20, ...styles.heroCard }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>
            {isOnline ? tf('reports.onlineTotal', { n: offsite.onlineCount }) : t('reports.onsiteTotal')}・{periodLabel(period)}
          </div>
          <div style={styles.display}>NT${isOnline ? offsite.onlineTotal : onsite.total}</div>
          {isOnline ? null : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
              <div style={{ ...styles.card, padding: 12 }}>
                <div style={styles.caption}>{t('reports.saleTotal')}</div>
                <div style={styles.metricValue}>NT${onsite.saleTotal}</div>
              </div>
              <div style={{ ...styles.card, padding: 12 }}>
                <div style={styles.caption}>{t('reports.balanceTotal')}</div>
                <div style={styles.metricValue}>NT${onsite.balanceTotal}</div>
              </div>
            </div>
          )}
        </div>

        {isOnline ? null : (
          <div style={{ marginTop: 20 }}>
            <CashCard
              key={`${selectedEventId ?? ''}|${period}|${cashFloat ?? ''}`}
              report={report}
              showDrawer={singleDay}
              cashFloat={cashFloat}
              onSaveCashFloat={onSaveCashFloat}
              readOnly={!selectedEventId || readOnly}
            />
          </div>
        )}

        {/* 場外已收＋總銷售額 */}
        <div style={{ marginTop: 20, ...styles.card }}>
          {offsite.count > 0 ? (
            <div style={{ marginBottom: 12 }}>
              <div style={styles.cardTitle}>{t('reports.offsiteTitle')}</div>
              <div style={{ ...styles.caption, marginTop: 4 }}>{t('reports.offsiteHint')}</div>
              <div style={{ marginTop: 8 }}>
                {offsite.preorderCount > 0 ? <MoneyRow label={t('reports.preorderPaid')} amount={offsite.preorderPaid} count={offsite.preorderCount} /> : null}
                {offsite.platforms.map((p) => <MoneyRow key={p.name} label={tf('reports.platform', { name: p.name })} amount={p.amount} count={p.count} />)}
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{t('reports.grandTotal')}</div>
            <div style={{ fontWeight: 800, fontSize: 28, letterSpacing: '-0.02em' }}>NT${report.total}</div>
          </div>
          {report.mismatches.length > 0 ? (
            <div style={{ ...styles.caption, marginTop: 8 }}>{tf('reports.mismatch', { n: report.mismatches.length, amount: report.mismatchTotal })}</div>
          ) : null}
        </div>

        {/* 多天時：每天小計，點一下看那一天 */}
        {!singleDay && report.days.length > 1 ? (
          <div style={{ marginTop: 20, ...styles.card }}>
            <div style={styles.cardTitle}>{t('reports.daysTitle')}</div>
            <div style={{ marginTop: 6 }}>
              {report.days.map((d) => (
                <button key={d.date} type="button" style={styles.dayBtn} disabled={!dateKeys.includes(d.date)} onClick={() => setPickedPeriod(d.date)}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 800, fontSize: 15 }}>
                    <span>{d.date}</span><span>NT${d.total}</span>
                  </span>
                  <span style={{ ...styles.caption, display: 'block', marginTop: 2 }}>{tf('reports.dayRow', { onsite: d.onsite, offsite: d.offsite, n: d.count })}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ marginTop: 20 }}>
          <ProductStatsCard report={report} />
        </div>

        <div style={{ marginTop: 20 }}>
          <TxDetailList transactions={report.txs} showDate={!singleDay} onVoid={onVoidTx} readOnly={readOnly} />
        </div>

        <div style={{ marginTop: 22 }}>
          <Button
            variant="primary"
            size="lg"
            disabled={!canExport}
            loading={exporting}
            onClick={onExportXlsx}
            style={{ width: '100%', boxShadow: canExport ? shadow.md : 'none' }}
            leftIcon={<Download size={20} />}
          >
            {exporting ? t('reports.exporting') : `${t('reports.export')}（${periodLabel(period)}）`}
          </Button>
          <CheckRow checked={splitByCategory} onChange={setSplitByCategory} label={t('reports.splitByCategory')} hint={t('reports.splitByCategoryHint')} />
          <button type="button" style={styles.csvLink} disabled={!canExport} onClick={onExportCsv}>
            {t('reports.exportCsv')}
          </button>
        </div>
      </div>

      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
  );
}
