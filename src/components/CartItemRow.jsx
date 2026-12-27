import { describeComponents, isBundleLine } from '../lib/cart.js';
import { t } from '../i18n/t.js';
import { useRegion } from '../lib/useRegion.js';
import { kit } from '../lib/uiPalette.js';
import Stepper from './Stepper.jsx';

/** 購物車的一行：結帳和預購加購共用。剩 1 個時減號變成移除 */
export default function CartItemRow({ item, canInc, onInc, onDec, onRemove }) {
  const { price } = useRegion();
  return (
    <div style={{ ...kit.split, ...kit.row, padding: '8px 0' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>
          {isBundleLine(item) ? <span style={{ ...kit.tag(), marginRight: 6 }}>{t('sales.bundleBadge')}</span> : null}
          {item.name}
        </div>
        {isBundleLine(item) ? <div style={kit.caption}>{describeComponents(item.components)}</div> : null}
        <div style={kit.caption}>{price(item.unitPrice)}{item.qty > 1 ? ` × ${item.qty} ＝ ${price(item.unitPrice * item.qty)}` : ''}</div>
      </div>
      <Stepper name={item.name} value={item.qty} canInc={canInc} onInc={onInc} onDec={item.qty > 1 ? onDec : onRemove} />
    </div>
  );
}
