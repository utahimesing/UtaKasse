import { useMemo, useRef, useState } from 'react';
import Button from './Button.jsx';
import OrderItemsEditor from './OrderItemsEditor.jsx';
import { t, tf } from '../i18n/t.js';
import { ui, border, shadow, surface } from '../lib/uiPalette.js';
import { STOCK_SHORT, findShortages } from '../lib/inventory.js';
import { itemsFromLines, linesFromItems, linesTotal, toInt } from '../lib/orderDraft.js';
import { txStockUsage } from '../lib/voidTx.js';

/**
 * 訂單表單（底部抽屜）
 * mode 'preorder'：手動新增／修改預購單
 * mode 'online'  ：登記電商訂單
 *
 * onSubmit(values, { allowOver })：存檔失敗就丟出錯誤，表單會留著並顯示原因。
 * reservations 要排除正在修改的這張單，否則會跟自己搶庫存。
 */
const S = {
  sheet: {
    width: '100%', boxSizing: 'border-box', ...surface.sheet, boxShadow: 'none',
    maxHeight: '92dvh', display: 'flex', flexDirection: 'column',
  },
  title: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 14px 10px 20px', ...surface.titleBar, flexShrink: 0 },
  body: { flex: 1, overflowY: 'auto', padding: '16px 20px' },
  footer: { flexShrink: 0, borderTop: border.solid, background: ui.white, padding: '12px 20px max(16px, env(safe-area-inset-bottom, 16px))' },
  label: { display: 'block', fontWeight: 800, fontSize: 14, color: ui.ink },
  input: {
    width: '100%', boxSizing: 'border-box', marginTop: 6, minHeight: 44, padding: '10px 14px', borderRadius: 10,
    border: border.solidSm, background: ui.white, color: ui.ink, fontWeight: 700, fontSize: 16, fontFamily: 'inherit',
  },
  row: { display: 'flex', gap: 12, marginTop: 14 },
  chip: (active) => ({
    minHeight: 44, padding: '0 16px', borderRadius: 999, border: border.solidSm, cursor: 'pointer',
    background: active ? ui.apricot : ui.white, color: ui.ink, fontWeight: 700, fontSize: 14, fontFamily: 'inherit',
    boxShadow: active ? shadow.sm : 'none',
  }),
  h3: { fontWeight: 800, fontSize: 17, margin: '22px 0 8px' },
  notice: { marginBottom: 10, padding: '10px 12px', borderRadius: 10, border: border.solidSm, background: ui.apricot, fontWeight: 700, fontSize: 13, lineHeight: 1.6 },
};

const PLATFORMS = ['賣貨便', '蝦皮', 'BOOTH'];
const OTHER = '其他';

function initialValues(mode, initial, today) {
  if (mode === 'online') {
    const platform = initial?.platform ?? PLATFORMS[0];
    const known = PLATFORMS.includes(platform);
    return { platform: known ? platform : OTHER, otherPlatform: known ? '' : platform, orderId: '', buyerName: '', date: today, discount: '' };
  }
  return {
    buyerName: initial?.buyerName ?? '',
    phoneLast5: initial?.phoneLast5 ?? '',
    orderId: initial?.orderId ?? '',
    note: initial?.note ?? '',
    depositPaid: initial ? String(initial.depositPaid ?? 0) : '',
  };
}

export default function OrderFormSheet({ mode, initial = null, today, products, reservations, onSubmit, onClose }) {
  const isOnline = mode === 'online';
  const [values, setValues] = useState(() => initialValues(mode, initial, today));
  const [lines, setLines] = useState(() => (isOnline ? [] : linesFromItems(initial?.items)));
  // 預購總金額預設跟著商品小計；手動改過、或匯入的單本來就不一樣，就用自己的數字
  const [totalOverride, setTotalOverride] = useState(() => (
    !isOnline && initial && initial.totalPrice !== linesTotal(linesFromItems(initial.items)) ? String(initial.totalPrice) : null
  ));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const set = (key) => (e) => { setError(''); setValues((v) => ({ ...v, [key]: e.target.value })); };

  const goods = linesTotal(lines);
  const items = useMemo(() => itemsFromLines(lines), [lines]);
  const shortages = useMemo(
    () => findShortages(txStockUsage({ items }), products, reservations),
    [items, products, reservations],
  );
  const overTotal = shortages.reduce((s, x) => s + x.over, 0);

  const total = isOnline ? goods - toInt(values.discount) : totalOverride === null ? goods : toInt(totalOverride);
  const deposit = isOnline ? 0 : toInt(values.depositPaid);
  const platform = values.platform === OTHER ? String(values.otherPlatform ?? '').trim() : values.platform;

  function findProblem() {
    if (!isOnline && !values.buyerName.trim()) return t('order.err.buyer');
    if (isOnline && !platform) return t('order.err.platform');
    if (isOnline && (!values.date || values.date > today)) return t('order.err.date');
    if (lines.length === 0) return t('order.err.items');
    if (isOnline && total < 0) return t('order.err.discount');
    if (!isOnline && deposit > total) return t('order.err.deposit');
    return '';
  }

  async function submit() {
    if (savingRef.current) return;
    const problem = findProblem();
    if (problem) { setError(problem); return; }
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const common = { buyerName: values.buyerName.trim(), orderId: values.orderId.trim(), items };
      await onSubmit(isOnline
        ? { ...common, platform, date: values.date, grossAmount: goods, discount: toInt(values.discount), subtotal: total }
        : {
          ...common, phoneLast5: values.phoneLast5.trim(), note: values.note.trim(),
          totalPrice: total, depositPaid: deposit, balanceDue: total - deposit,
        }, { allowOver: shortages.length > 0 });
    } catch (e) {
      console.error(e);
      setError(e?.code === STOCK_SHORT ? tf('order.err.stockChanged', { detail: e.message }) : `${t('order.err.save')}：${e instanceof Error ? e.message : '未知錯誤'}`);
      setSaving(false);
      savingRef.current = false;
    }
  }

  const title = isOnline ? t('order.titleOnline') : initial ? t('order.titleEdit') : t('order.titleNew');
  const saveLabel = isOnline ? t('order.saveOnline') : t('order.savePreorder');

  return (
    <div style={{ position: 'fixed', inset: 0, ...surface.overlay, zIndex: 2000, display: 'flex', alignItems: 'flex-end' }}>
      <div style={S.sheet} role="dialog" aria-label={title}>
        <div style={S.title}>
          <div style={{ fontWeight: 800, fontSize: 17 }}>{title}</div>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving} aria-label={t('common.close')}>✕</Button>
        </div>

        <div style={S.body}>
          {isOnline ? (
            <>
              <div style={S.label}>{t('order.platform')}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {[...PLATFORMS, OTHER].map((p) => (
                  <button key={p} type="button" aria-pressed={values.platform === p} style={S.chip(values.platform === p)} onClick={() => { setError(''); setValues((v) => ({ ...v, platform: p })); }}>{p}</button>
                ))}
              </div>
              {values.platform === OTHER ? (
                <input style={S.input} value={values.otherPlatform} maxLength={20} onChange={set('otherPlatform')} placeholder={t('order.platformPlaceholder')} />
              ) : null}
              <div style={S.row}>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.orderNoOptional')}
                  <input style={S.input} value={values.orderId} maxLength={60} onChange={set('orderId')} />
                </label>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.date')}
                  <input type="date" style={S.input} value={values.date} max={today} onChange={set('date')} />
                </label>
              </div>
            </>
          ) : (
            <>
              <div style={{ ...S.row, marginTop: 0 }}>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.buyer')}
                  <input style={S.input} value={values.buyerName} maxLength={60} onChange={set('buyerName')} />
                </label>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.last5')}
                  <input style={S.input} value={values.phoneLast5} maxLength={10} inputMode="numeric" onChange={set('phoneLast5')} />
                </label>
              </div>
              <label style={{ ...S.label, marginTop: 14 }}>{t('order.orderNoOptional')}
                <input style={S.input} value={values.orderId} maxLength={60} onChange={set('orderId')} />
              </label>
            </>
          )}

          <div style={S.h3}>{t('order.items')}</div>
          <OrderItemsEditor lines={lines} onChange={(next) => { setError(''); setLines(next); }} products={products} reservations={reservations} />

          {isOnline ? (
            <div style={S.row}>
              <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.buyerOptional')}
                <input style={S.input} value={values.buyerName} maxLength={60} onChange={set('buyerName')} />
              </label>
              <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.discountOptional')}
                <input type="number" inputMode="numeric" min={0} style={S.input} value={values.discount} onChange={set('discount')} placeholder="0" />
              </label>
            </div>
          ) : (
            <>
              <div style={S.row}>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.total')}
                  <input
                    type="number" inputMode="numeric" min={0} style={S.input}
                    value={totalOverride ?? String(goods)}
                    onChange={(e) => { setError(''); setTotalOverride(e.target.value === '' ? null : e.target.value); }}
                  />
                </label>
                <label style={{ ...S.label, flex: 1, minWidth: 0 }}>{t('order.deposit')}
                  <input type="number" inputMode="numeric" min={0} style={S.input} value={values.depositPaid} onChange={set('depositPaid')} placeholder="0" />
                </label>
              </div>
              <Button variant="secondary" size="sm" style={{ marginTop: 10 }} onClick={() => { setError(''); setValues((v) => ({ ...v, depositPaid: String(total) })); }}>
                {t('order.paidInFull')}
              </Button>
              <label style={{ ...S.label, marginTop: 14 }}>{t('order.noteOptional')}
                <input style={S.input} value={values.note} maxLength={200} onChange={set('note')} />
              </label>
            </>
          )}
        </div>

        <div style={S.footer}>
          {shortages.length > 0 ? (
            <div style={S.notice} role="alert">
              {shortages.map((s) => (
                <div key={s.productId}>{tf('order.shortLine', { name: s.name, available: s.available, need: s.need })}</div>
              ))}
            </div>
          ) : null}
          {error ? <div style={S.notice} role="alert">{error}</div> : null}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 14 }}>{isOnline ? t('order.onlineTotal') : t('order.balance')}</span>
            <span style={{ fontWeight: 800, fontSize: 24 }}>NT${isOnline ? total : total - deposit}</span>
          </div>
          <Button
            variant={overTotal > 0 ? 'destructiveFilled' : 'primary'} size="lg" loading={saving}
            onClick={submit} style={{ width: '100%' }}
          >
            {overTotal > 0 ? tf('order.saveOver', { label: saveLabel, n: overTotal }) : saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
