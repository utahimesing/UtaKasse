import { t, tf } from '../i18n/t.js';
import Badge from './Badge.jsx';
import { safeImageSrc } from '../lib/imageSource.js';
import {
  PRODUCT_PLACEHOLDER_BACKGROUNDS,
  productPlaceholderVariantIndex,
  border,
  shadow,
  ui,
} from '../lib/uiPalette.js';

const S = {
  card: {
    borderRadius: 14, color: ui.ink,
    background: ui.white,
    border: border.solid,
    boxShadow: shadow.md,
    position: 'relative', overflow: 'hidden', padding: 12,
  },
  media: {
    borderRadius: 8, width: '100%', aspectRatio: '1/1',
    border: border.solidSm,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    position: 'relative', overflow: 'hidden', marginBottom: 10,
  },
  topRow: {
    position: 'absolute', top: 8, left: 8, right: 8,
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    pointerEvents: 'none',
  },
  name: {
    textAlign: 'center', fontWeight: 800, fontSize: 14,
    color: ui.ink, lineHeight: 1.3, minHeight: 20,
  },
  bottom: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    gap: 4, minHeight: 26, marginTop: 6,
  },
};

/**
 * product 若經過 withAvailability()：stock＝可賣量，另有 onHand（在庫）與 reservedQty（預購保留）。
 * showBreakdown（後台用）：顯示在庫，有保留時多一行「保留／可賣」。
 */
export default function ProductCard({ product, cartQty, onClick, nameStyle, showBreakdown = false }) {
  const stock = product?.stock;
  const isUnlimited = stock === null || stock === undefined;
  const isSoldOut = stock === 0;
  const isLowStock = typeof stock === 'number' && stock > 0 && stock <= 5;
  const reservedQty = product?.reservedQty ?? 0;
  // 還有貨、但全部是預購的：仍可以點，點了會說明是誰訂的
  const allReserved = isSoldOut && reservedQty > 0 && (product?.onHand ?? 0) > 0;
  const blocked = isSoldOut && !allReserved && !showBreakdown;
  const imageSrc = safeImageSrc(product?.imageUrl);
  const hasImage = !!imageSrc;
  const inCart = typeof cartQty === 'number' && cartQty > 0;
  const placeholderBg = PRODUCT_PLACEHOLDER_BACKGROUNDS[productPlaceholderVariantIndex(product?.id)];

  return (
    <div
      className="pressable" role="button" tabIndex={0} onClick={onClick}
      style={{
        ...S.card,
        // 已加入購物車：底色改杏色
        background: inCart ? ui.apricot : ui.white,
        cursor: blocked ? 'not-allowed' : 'pointer',
        opacity: isSoldOut && !showBreakdown ? 0.55 : 1,
        pointerEvents: blocked ? 'none' : 'auto',
      }}
    >
      <div style={{ ...S.media, background: hasImage ? ui.white : placeholderBg }}>
        {hasImage
          ? <img src={imageSrc} alt={product?.name ?? 'product'} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : <span style={{ fontWeight: 700, color: ui.muted, fontSize: 11 }}>{t('product.placeholder')}</span>
        }
      </div>

      <div style={S.topRow}>
        {product?.isNew
          ? <Badge variant="new">{t('product.newBadge')}</Badge>
          : (product?.type ?? 'single') === 'bundle'
            ? <Badge variant="category-active">{t('sales.bundleBadge')}</Badge>
            : <span />}
        {inCart
          ? <Badge variant="bonus">{cartQty}</Badge>
          : <span />}
      </div>

      <div style={{ ...S.name, ...nameStyle }}>{product?.name}</div>

      <div style={S.bottom}>
        <div style={{ flexShrink: 0 }}>
          {showBreakdown ? (
            !isUnlimited && <Badge variant={isLowStock || isSoldOut ? 'low' : 'stock'}>{t('product.onHand')} {product.onHand}</Badge>
          ) : (
            <>
              {!isUnlimited && !isSoldOut && <Badge variant={isLowStock ? 'low' : 'stock'}>{t('product.available')} {stock}</Badge>}
              {allReserved && <Badge variant="low">{t('product.allReserved')}</Badge>}
              {isSoldOut && !allReserved && <Badge variant="sold">{t('product.soldOut')}</Badge>}
            </>
          )}
        </div>
        <div style={{ color: ui.ink, fontWeight: 800, fontSize: 17, flexShrink: 0 }}>NT${product?.price ?? 0}</div>
      </div>
      {showBreakdown && !isUnlimited && reservedQty > 0 ? (
        <div style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: ui.muted }}>
          {tf('product.breakdown', { reserved: reservedQty, available: stock })}
        </div>
      ) : null}
    </div>
  );
}
