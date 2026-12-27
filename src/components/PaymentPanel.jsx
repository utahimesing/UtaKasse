import { Banknote, Smartphone } from 'lucide-react';
import NumpadDigits from './NumpadDigits.jsx';
import { t } from '../i18n/t.js';
import { quickCashOptions } from '../lib/cash.js';
import { money } from '../lib/money.js';
import { useRegion } from '../lib/useRegion.js';
import { icon, kit, radius, ui } from '../lib/uiPalette.js';

const option = (active) => ({
  minHeight: 46, padding: '0 8px', borderRadius: radius.md, border: `2px solid ${active ? ui.green : 'transparent'}`,
  background: active ? ui.greenSoft : ui.fill, color: ui.ink, fontWeight: active ? 800 : 500, fontSize: 15, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
});

/** 收款方式＋現金輸入：結帳和預購取件共用。cashInput 是字串 */
export default function PaymentPanel({ methods, selected, onSelect, total, cashInput, onCashInput }) {
  const { price, cashSteps } = useRegion();
  const cashValue = Number(cashInput) || 0;
  const change = cashValue - total;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: 6 }}>
        {methods.map((m) => {
          const active = selected?.id === m.id;
          const Icon = m.isCash ? Banknote : Smartphone;
          return (
            <button key={m.id} type="button" aria-pressed={active} style={option(active)} onClick={() => onSelect(m)}>
              <Icon size={icon.button} />{m.name}
            </button>
          );
        })}
      </div>

      {selected?.isCash ? (
        <>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {quickCashOptions(total, cashSteps).map((amount, i) => (
              <button key={amount} type="button" aria-pressed={cashValue === amount} style={{ ...option(cashValue === amount), flex: 1 }} onClick={() => onCashInput(String(amount))}>
                {i === 0 ? t('sales.exact') : money(amount)}
              </button>
            ))}
          </div>
          <div style={{ ...kit.split, padding: '6px 2px' }}>
            <span style={{ fontWeight: 500 }}>{t('sales.received')} <b style={{ fontSize: 20 }}>{price(cashValue)}</b></span>
            <span style={{ fontWeight: 500 }}>{t('sales.change')} <b style={{ fontSize: 20 }}>{change >= 0 && cashValue > 0 ? price(change) : '—'}</b></span>
          </div>
          <NumpadDigits value={cashInput} onChange={onCashInput} />
        </>
      ) : (
        <div style={{ ...kit.notice('info'), marginTop: 8 }}>
          {selected ? t('sales.confirmPaidHint') : t('sales.noPayment')}
        </div>
      )}
    </div>
  );
}
