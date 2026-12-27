import { useState } from 'react';
import { t, tf } from '../i18n/t.js';
import { kit } from '../lib/uiPalette.js';
import { useRegion } from '../lib/useRegion.js';
import Disclosure from './Disclosure.jsx';
import { channelLabel, paymentText } from '../lib/salesReport.js';
import { describeTxItems, describeTxActivities, txDiscountTotal } from '../lib/reportModel.js';
import { isVoided, VOID_REASON_PRESETS, VOID_REASON_MAX } from '../lib/voidTx.js';
import { getTimeHMS } from '../lib/zonedTime.js';
import Button from './Button.jsx';

/**
 * 報表頁「交易明細」：可收合，最新的在最上面。傳進來的 transactions 已經是選定期間的。
 * v1.1.1：每筆可「作廢」（兩段確認：按作廢 → 確定作廢）；作廢的保留顯示、加刪除線。
 * readOnly（封存場次）時不顯示作廢按鈕。
 */
const STRIKE = { textDecoration: 'line-through', opacity: 0.6 };

export default function TxDetailList({ transactions, showDate = false, onVoid, readOnly = false }) {
  const { price, timeZone } = useRegion();
  const [confirmingId, setConfirmingId] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const txs = [...(transactions ?? [])]
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const voidedCount = txs.filter(isVoided).length;
  const canVoid = !readOnly && typeof onVoid === 'function';

  function startVoid(txId) {
    setConfirmingId(txId);
    setReason('');
  }

  async function confirmVoid(tx) {
    if (busy) return;
    setBusy(true);
    try {
      await onVoid(tx, reason);
      setConfirmingId(null);
      setReason('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Disclosure title={t('reports.txDetailTitle')} note={[tf('closeout.count', { n: txs.length - voidedCount }), voidedCount > 0 ? tf('reports.voidedCount', { n: voidedCount }) : ''].filter(Boolean).join('・')}>
      {txs.length === 0 ? <div style={kit.caption}>{t('reports.txDetailEmpty')}</div> : null}
      {txs.map((tx, idx) => {
        const voided = isVoided(tx);
        const strike = voided ? STRIKE : null;
        const discount = txDiscountTotal(tx);
        const activities = describeTxActivities(tx);
        const confirming = confirmingId === tx.id;
        return (
          <div key={tx.id ?? idx} style={kit.row}>
            <div style={kit.split}>
              <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 8px' }}>
                <b style={strike}>#{tx.receiptNo ?? '—'}</b>
                <span style={kit.caption}>{showDate ? `${String(tx.date).slice(5)} ` : ''}{String(tx.time ?? '').slice(0, 5)}</span>
                <span style={kit.tag('soft')}>{channelLabel(tx)}</span>
                {voided ? <span style={kit.tag('grey')}>{t('void.badge')}</span> : null}
              </span>
              <b style={{ fontSize: 17, whiteSpace: 'nowrap', ...strike }}>{price(tx.subtotal)}</b>
            </div>
            <div style={{ marginTop: 4, ...strike }}>{describeTxItems(tx)}</div>
            {discount > 0 ? <div style={kit.caption}>{t('reports.discountLabel')} −{price(discount)}</div> : null}
            {activities ? <div style={kit.caption}>{t('reports.activityLabel')}：{activities}</div> : null}
            <div style={kit.split}>
              <span style={kit.caption}>{paymentText(tx)}{tx.note ? `・${tx.note}` : ''}</span>
              {canVoid && !voided && !confirming
                ? <Button variant="destructive" size="sm" style={{ flexShrink: 0 }} onClick={() => startVoid(tx.id)}>{t('void.button')}</Button>
                : null}
            </div>
            {voided ? (
              <div style={kit.caption}>
                {tf('void.at', { time: Number.isFinite(tx.voidedAt) ? getTimeHMS(new Date(tx.voidedAt), timeZone) : '' })}
                {tx.voidReason ? `・${tx.voidReason}` : ''}
              </div>
            ) : null}
            {confirming ? (
              <VoidPanel tx={tx} reason={reason} setReason={setReason} busy={busy} onBack={() => setConfirmingId(null)} onConfirm={() => confirmVoid(tx)} />
            ) : null}
          </div>
        );
      })}
    </Disclosure>
  );
}

function VoidPanel({ tx, reason, setReason, busy, onBack, onConfirm }) {
  const { price } = useRegion();
  const amount = tx.subtotal ?? 0;
  const isPreorder = tx.type === 'preorder_pickup';
  const effects = [t('void.effectKeep'), t('void.effectReport'), t('void.effectStock')];
  if (isPreorder) effects.push(t('void.effectPreorder'), t('void.effectAddOn'));

  return (
    <div style={{ ...kit.notice('error'), marginTop: 10, color: 'inherit' }} role="group" aria-label={t('void.confirm')}>
      <div style={{ fontWeight: 800, fontSize: 16 }}>
        {tf('void.confirmTitle', { no: tx.receiptNo ?? '—', amount: price(amount) })}
      </div>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {effects.map((e) => <li key={e}>{e}</li>)}
      </ul>
      {amount > 0 ? (
        <div style={{ marginTop: 8, fontWeight: 800 }}>
          {tf('void.refundHint', { amount: price(amount), method: tx.payments?.[0]?.methodName || '—' })}
        </div>
      ) : null}
      <div style={{ ...kit.label, marginTop: 10 }}>{t('void.reasonLabel')}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        {VOID_REASON_PRESETS.map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} style={{ ...kit.chip(reason === r), ...(reason === r ? null : { background: '#fff' }) }} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>
        ))}
      </div>
      <input
        type="text"
        value={reason}
        maxLength={VOID_REASON_MAX}
        placeholder={t('void.reasonPlaceholder')}
        onChange={(e) => setReason(e.target.value)}
        style={kit.input}
      />
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <Button variant="secondary" onClick={onBack} disabled={busy} style={{ flex: 1 }}>{t('void.back')}</Button>
        <Button variant="destructiveFilled" onClick={onConfirm} loading={busy} style={{ flex: 1 }}>{t('void.confirm')}</Button>
      </div>
    </div>
  );
}
