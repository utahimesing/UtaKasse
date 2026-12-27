import { useCallback, useEffect, useState } from 'react';
import Button from './Button.jsx';
import OrderFormSheet from './OrderFormSheet.jsx';
import db, { commitSaleTx, createUUID, voidTransaction } from '../db.js';
import { t, tf } from '../i18n/t.js';
import { ui, border, shadow, surface } from '../lib/uiPalette.js';
import { ONLINE_EVENT_ID } from '../lib/events.js';
import { generateUniqueReceiptNo } from '../lib/receipt.js';
import { describeTxItems } from '../lib/reportModel.js';
import { isVoided } from '../lib/voidTx.js';
import { getTaipeiDateKey, getTaipeiTimeHMS } from '../lib/dateTaipei.js';

/** 電商登記：平台賣掉的訂單手動輸入，存檔就扣庫存。清單只列最近的，完整紀錄在報表 */
const RECENT_LIMIT = 30;

const S = {
  caption: { color: ui.muted, fontWeight: 600, fontSize: 12, lineHeight: 1.6 },
  card: { ...surface.card, boxShadow: shadow.sm, padding: 14, marginBottom: 12 },
  strike: { textDecoration: 'line-through', color: ui.muted },
  voidBtn: {
    minHeight: 44, minWidth: 64, padding: '0 14px', borderRadius: 10, border: border.dashed, background: ui.white,
    color: ui.ink, fontWeight: 700, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer',
  },
};

export default function OnlineSalesPanel({ products, reservations, onChanged, toast }) {
  const [sales, setSales] = useState([]);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    const rows = await db.transactions.where('eventId').equals(ONLINE_EVENT_ID).toArray();
    setSales(rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
  }, []);

  useEffect(() => {
    Promise.resolve().then(load).catch((e) => console.error(e));
  }, [load]);

  async function submit(values, { allowOver }) {
    const now = new Date();
    const receiptNo = await generateUniqueReceiptNo();
    await commitSaleTx({
      id: createUUID(),
      receiptNo,
      eventId: ONLINE_EVENT_ID,
      date: values.date,
      createdAt: now.getTime(),
      time: getTaipeiTimeHMS(now),
      type: 'online_store',
      preorderId: null,
      platform: values.platform,
      externalOrderId: values.orderId || null,
      items: values.items,
      subtotal: values.subtotal,
      grossAmount: values.grossAmount,
      discounts: values.discount > 0
        ? [{ ruleId: 'online-discount', ruleName: t('online.discountName'), times: 1, amount: values.discount }]
        : [],
      payments: [{ methodId: null, methodName: values.platform, amount: values.subtotal, isCash: false }],
      depositAlreadyPaid: 0,
      bonusesTriggered: [],
      note: [values.orderId, values.buyerName].filter(Boolean).join('・') || null,
    }, { allowOver });
    setFormOpen(false);
    toast.show(tf('online.saved', { no: receiptNo }), 'success');
    await refresh();
  }

  async function voidSale(tx) {
    if (!window.confirm(tf('online.voidConfirm', { platform: tx.platform ?? '', amount: tx.subtotal ?? 0 }))) return;
    try {
      await voidTransaction(tx.id);
      toast.show(tf('void.done', { no: tx.receiptNo ?? '—' }), 'success');
    } catch (e) {
      console.error(e);
      toast.show(`${t('void.failed')}：${e instanceof Error ? e.message : '未知錯誤'}`, 'error');
    }
    await refresh();
  }

  // 資料已經存好，畫面更新失敗不能讓人以為沒存到
  async function refresh() {
    await Promise.all([load(), onChanged()]).catch((e) => console.error(e));
  }

  return (
    <div style={{ padding: '0 6px 0 0' }}>
      <div style={S.caption}>{t('online.hint')}</div>
      <Button variant="primary" size="lg" style={{ width: '100%', margin: '12px 0 22px' }} onClick={() => setFormOpen(true)}>
        {t('online.add')}
      </Button>

      <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 10 }}>{t('online.recent')}</div>
      {sales.length === 0 ? <div style={S.caption}>{t('online.empty')}</div> : null}
      {sales.slice(0, RECENT_LIMIT).map((tx) => {
        const voided = isVoided(tx);
        return (
          <div key={tx.id} style={S.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 15, ...(voided ? S.strike : null) }}>{tx.platform}</div>
              <div style={{ fontWeight: 800, fontSize: 17, ...(voided ? S.strike : null) }}>NT${tx.subtotal ?? 0}</div>
            </div>
            <div style={{ marginTop: 6, fontWeight: 600, fontSize: 14, lineHeight: 1.5, ...(voided ? S.strike : null) }}>{describeTxItems(tx)}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <div style={S.caption}>{tx.date}・#{tx.receiptNo ?? '—'}{tx.note ? `・${tx.note}` : ''}{voided ? `・${t('void.badge')}` : ''}</div>
              {voided ? null : <button type="button" style={S.voidBtn} onClick={() => voidSale(tx)}>{t('void.button')}</button>}
            </div>
          </div>
        );
      })}
      {sales.length > RECENT_LIMIT ? <div style={S.caption}>{tf('online.more', { n: RECENT_LIMIT })}</div> : null}

      {formOpen ? (
        <OrderFormSheet
          mode="online"
          initial={{ platform: sales[0]?.platform }}
          today={getTaipeiDateKey(new Date())}
          products={products}
          reservations={reservations}
          onSubmit={submit}
          onClose={() => setFormOpen(false)}
        />
      ) : null}
    </div>
  );
}
