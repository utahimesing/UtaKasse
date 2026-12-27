import { t, tf } from '../i18n/t.js';
import { useRegion } from '../lib/useRegion.js';
import { LOW_STOCK } from '../lib/inventory.js';
import { kit, radius, ui } from '../lib/uiPalette.js';
import ProductImage from './ProductImage.jsx';

const S = {
  card: {
    position: 'relative', display: 'block', width: '100%', padding: 0, overflow: 'hidden', textAlign: 'left', color: ui.ink,
    borderRadius: radius.lg, border: `1px solid ${ui.line}`, background: ui.white, cursor: 'pointer',
  },
  name: {
    fontWeight: 700, fontSize: 14, lineHeight: 1.3, minHeight: '2.6em', wordBreak: 'break-word',
    display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden',
  },
  qty: {
    position: 'absolute', top: 6, right: 6, minWidth: 28, height: 28, padding: '0 6px', boxSizing: 'border-box', borderRadius: 14,
    background: ui.orange, color: ui.ink, fontWeight: 800, fontSize: 16, lineHeight: '28px', textAlign: 'center',
  },
};

/** 收銀台的商品卡。product 要先經過 withAvailability()：stock＝可賣量，不是在庫 */
export default function ProductCard({ product, cartQty = 0, onClick }) {
  const { shortPrice } = useRegion();
  const stock = product.stock;
  const unlimited = typeof stock !== 'number';
  const left = unlimited ? null : Math.max(0, stock - cartQty);
  const soldOut = stock === 0;
  // 還有貨、但全部是預購的：仍可以點，點了會說明是誰訂的
  const allReserved = soldOut && (product.reservedQty ?? 0) > 0 && (product.onHand ?? 0) > 0;
  const tag = product.type === 'bundle' ? t('sales.bundleBadge') : product.isNew ? t('product.newBadge') : null;
  const stockText = allReserved ? t('product.allReserved') : soldOut ? t('product.soldOut') : unlimited ? '' : tf('product.left', { n: left });

  return (
    <button
      type="button" onClick={onClick} disabled={soldOut && !allReserved}
      style={{
        ...S.card,
        ...(cartQty > 0 ? { background: ui.greenSoft, border: `1px solid ${ui.green}`, boxShadow: `0 0 0 1.5px ${ui.green}` } : null),
        ...(soldOut ? { opacity: 0.5, cursor: allReserved ? 'pointer' : 'not-allowed' } : null),
      }}
    >
      <ProductImage product={product} />
      {tag ? <span style={{ ...kit.tag('green'), position: 'absolute', top: 6, left: 6 }}>{tag}</span> : null}
      {cartQty > 0 ? <span style={S.qty}>{cartQty}</span> : null}
      <span style={{ display: 'block', padding: '6px 8px 8px' }}>
        <span style={S.name}>{product.name}</span>
        <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 4, marginTop: 2 }}>
          <b style={{ fontSize: 16, fontWeight: 800 }}>{shortPrice(product.price)}</b>
          <span style={{ fontSize: 13, fontWeight: left !== null && left <= LOW_STOCK ? 700 : 500, color: left !== null && left <= LOW_STOCK ? ui.low : ui.muted }}>{stockText}</span>
        </span>
      </span>
    </button>
  );
}
