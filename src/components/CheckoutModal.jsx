import { CircleCheck, Gift } from 'lucide-react';
import Sheet from './Sheet.jsx';
import Button from './Button.jsx';
import CartItemRow from './CartItemRow.jsx';
import DiscountLines from './DiscountLines.jsx';
import PaymentPanel from './PaymentPanel.jsx';
import { buttonVariants, icon, kit } from '../lib/uiPalette.js';
import { t, tf } from '../i18n/t.js';
import { useRegion } from '../lib/useRegion.js';

export default function CheckoutModal({
  cart, totals, totalAmount, getMaxQty, paymentMethods, selectedPayment, onSelectPayment,
  cashInput, onCashInput, checkoutPhase, onCheckout, bonusesTriggered, onInc, onDec, onRemove, onClose,
}) {
  const { price } = useRegion();
  const isCash = !!selectedPayment?.isCash;
  const change = (Number(cashInput) || 0) - totalAmount;
  const short = isCash && change < 0;
  const idle = checkoutPhase === 'idle';
  const free = totalAmount <= 0;

  const buttonLabel = !idle && checkoutPhase === 'done'
    ? t('sales.checkoutDone')
    : short ? tf('sales.short', { amount: price(-change) })
      : isCash ? (change > 0 ? tf('sales.checkoutChange', { amount: price(change) }) : t('sales.checkoutExact'))
        : tf('sales.checkoutPaid', { amount: price(totalAmount) });

  const footer = (
    <>
      {/* 手機橫放時這塊會比螢幕高，讓它自己捲，完成按鈕永遠看得到 */}
      <div style={{ maxHeight: 'calc(100dvh - 210px)', overflowY: 'auto' }}>
        {bonusesTriggered.length > 0 ? (
          <div style={{ ...kit.notice('warn'), padding: '8px 12px', marginBottom: 8, display: 'flex', gap: 8 }} role="status">
            <Gift size={icon.button} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t('sales.bonusShort')}<b style={{ fontSize: 16 }}>{bonusesTriggered.map((b) => b.bonusText ?? b.ruleName).join('、')}</b></span>
          </div>
        ) : null}
        <div style={{ ...kit.split, alignItems: 'baseline', marginBottom: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>{t('sales.due')}</span>
          <span>
            {totals.totalDiscount > 0 ? <s style={{ ...kit.caption, fontSize: 15, marginRight: 8 }}>{price(totals.grossAmount)}</s> : null}
            <b style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>{price(totalAmount)}</b>
          </span>
        </div>
        <PaymentPanel methods={paymentMethods} selected={selectedPayment} onSelect={onSelectPayment} total={totalAmount} cashInput={cashInput} onCashInput={onCashInput} />
      </div>
      <Button
        variant="cta" size="lg" block
        loading={checkoutPhase === 'processing'}
        disabled={checkoutPhase === 'processing' || free}
        aria-disabled={short || !idle}
        onClick={onCheckout}
        leftIcon={checkoutPhase === 'done' ? <CircleCheck size={icon.button} /> : null}
        // 金額不足：看起來不能按，但仍可點，點了會說明原因
        style={{ marginTop: 10, fontSize: 20, ...(short && idle ? { ...buttonVariants.disabled, cursor: 'pointer' } : checkoutPhase === 'done' ? buttonVariants.primary : null) }}
      >
        {buttonLabel}
      </Button>
    </>
  );

  return (
    <Sheet title={t('sales.checkout')} full onClose={onClose} closeDisabled={!idle} footer={footer}>
      {cart.map((it) => (
        <CartItemRow
          key={it.lineId} item={it} canInc={it.qty < getMaxQty(it)}
          onInc={() => onInc(it.lineId)} onDec={() => onDec(it.lineId)} onRemove={() => onRemove(it.lineId)}
        />
      ))}
      <DiscountLines totals={totals} />
    </Sheet>
  );
}
