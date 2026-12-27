import { Tag } from 'lucide-react';
import { t } from '../i18n/t.js';
import { useRegion } from '../lib/useRegion.js';
import { icon, kit } from '../lib/uiPalette.js';

/** 套用的合購折扣，每條一列（結帳和預購加購共用） */
export default function DiscountLines({ totals }) {
  const { price } = useRegion();
  if (!totals?.discounts?.length) return null;
  return (
    <div style={{ padding: '8px 0' }}>
      {totals.discounts.map((d) => (
        <div key={d.ruleId} style={{ ...kit.split, padding: '4px 0', fontWeight: 700 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Tag size={icon.inline} />{d.ruleName} ×{d.times}</span>
          <span>−{price(d.amount)}</span>
        </div>
      ))}
      {totals.approximate ? <div style={kit.caption}>{t('sales.discountApprox')}</div> : null}
    </div>
  );
}
