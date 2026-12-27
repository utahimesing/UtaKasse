import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import Button from './Button.jsx';
import EmptyState from './EmptyState.jsx';
import OrderFormSheet from './OrderFormSheet.jsx';
import db, { commitSaleTx, createUUID, voidTransaction } from '../db.js';
import { t, tf } from '../i18n/t.js';
import { icon, kit } from '../lib/uiPalette.js';
import { useRegion } from '../lib/useRegion.js';
import { ONLINE_EVENT_ID } from '../lib/events.js';
import { generateUniqueReceiptNo } from '../lib/receipt.js';
import { describeTxItems } from '../lib/reportModel.js';
import { isVoided } from '../lib/voidTx.js';
import { getDateKey, getTimeHMS } from '../lib/zonedTime.js';

/** 電商登記：平台賣掉的訂單手動輸入，存檔就扣庫存。清單只列最近的，完整紀錄在報表 */
const RECENT_LIMIT = 30;

const STRIKE = { textDecoration: 'line-through', opacity: 0.6 };

export default function OnlineSalesPanel({ products, reservations, onChanged, toast }) {
  const { price } = useRegion();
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
      time: getTimeHMS(now),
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
    if (!window.confirm(tf('online.voidConfirm', { platform: tx.platform ?? '', amount: price(tx.subtotal) }))) return;
    try {
      await voidTransaction(tx.id);
      toast.show(tf('void.done', { no: tx.receiptNo ?? '—' }), 'success');
    } catch (e) {
      console.error(e);
      toast.show(`${t('void.failed')}：${e instanceof Error ? e.message : t('common.unknownError')}`, 'error');
    }
    await refresh();
  }

  // 資料已經存好，畫面更新失敗不能讓人以為沒存到
  async function refresh() {
    await Promise.all([load(), onChanged()]).catch((e) => console.error(e));
  }

  return (
    <div>
      <Button block leftIcon={<Plus size={icon.button} />} onClick={() => setFormOpen(true)}>{t('order.titleOnline')}</Button>
      <div style={{ ...kit.caption, margin: '8px 0 16px' }}>{t('online.hint')}</div>

      {sales.length === 0 ? <EmptyState title={t('online.empty')} /> : <h2 style={kit.h2}>{t('online.recent')}</h2>}
      {sales.slice(0, RECENT_LIMIT).map((tx) => {
        const voided = isVoided(tx);
        return (
          <div key={tx.id} style={kit.row}>
            <div style={{ ...kit.split, fontWeight: 800, fontSize: 17, ...(voided ? STRIKE : null) }}>
              <span>{tx.platform}</span><span>{price(tx.subtotal)}</span>
            </div>
            <div style={{ marginTop: 4, ...(voided ? STRIKE : null) }}>{describeTxItems(tx)}</div>
            <div style={{ ...kit.split, marginTop: 4 }}>
              <span style={kit.caption}>{tx.date}・#{tx.receiptNo ?? '—'}{tx.note ? `・${tx.note}` : ''}</span>
              {voided
                ? <span style={kit.tag('grey')}>{t('void.badge')}</span>
                : <Button variant="destructive" size="sm" style={{ flexShrink: 0 }} onClick={() => voidSale(tx)}>{t('void.button')}</Button>}
            </div>
          </div>
        );
      })}
      {sales.length > RECENT_LIMIT ? <div style={{ ...kit.caption, marginTop: 12 }}>{tf('online.more', { n: RECENT_LIMIT })}</div> : null}

      {formOpen ? (
        <OrderFormSheet
          mode="online"
          initial={{ platform: sales[0]?.platform }}
          today={getDateKey(new Date())}
          products={products}
          reservations={reservations}
          onSubmit={submit}
          onClose={() => setFormOpen(false)}
        />
      ) : null}
    </div>
  );
}
