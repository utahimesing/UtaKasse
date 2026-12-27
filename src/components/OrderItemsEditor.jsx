import { useMemo, useState } from 'react';
import { Plus, Minus, Trash2 } from 'lucide-react';
import BundlePickerModal from './BundlePickerModal.jsx';
import { t, tf } from '../i18n/t.js';
import { ui, border, surface, shadow } from '../lib/uiPalette.js';
import { describeComponents, makeBundleLine } from '../lib/cart.js';
import { availableOf } from '../lib/inventory.js';
import { addProductLine, setQty, setUnitPrice } from '../lib/orderDraft.js';

/**
 * 訂單商品編輯（手動預購、電商登記共用）
 * 上面是已加入的商品（數量、單價可改），下面點一下商品就加入。
 * 不會擋超量：訂單可能已經成立了，由外層表單顯示提醒。
 */
const S = {
  line: { padding: '10px 0', borderBottom: `1px solid ${ui.lineSoft}` },
  caption: { color: ui.muted, fontWeight: 600, fontSize: 12 },
  round: {
    width: 44, height: 44, padding: 0, borderRadius: 10, border: border.solidSm, background: ui.white, color: ui.ink,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
  },
  price: {
    width: 84, minHeight: 44, boxSizing: 'border-box', padding: '0 10px', borderRadius: 10, border: border.solidSm,
    background: ui.white, color: ui.ink, fontWeight: 700, fontSize: 16, fontFamily: 'inherit', textAlign: 'right',
  },
  search: {
    width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 14px', borderRadius: 10, border: border.solidSm,
    background: ui.white, color: ui.ink, fontWeight: 600, fontSize: 16, fontFamily: 'inherit',
  },
  pickList: { ...surface.card, boxShadow: shadow.sm, marginTop: 10, maxHeight: 264, overflowY: 'auto' },
  pickRow: {
    width: '100%', minHeight: 48, padding: '8px 12px', border: 'none', borderBottom: `1px solid ${ui.lineSoft}`,
    background: 'transparent', color: ui.ink, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
};

export default function OrderItemsEditor({ lines, onChange, products, reservations }) {
  const [query, setQuery] = useState('');
  const [bundlePicking, setBundlePicking] = useState(null);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const getStock = (id) => availableOf(productsById.get(id), reservations);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !p.archived && (!q || String(p.name ?? '').toLowerCase().includes(q)))
      .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
  }, [products, query]);

  function pick(product) {
    if ((product.type ?? 'single') === 'bundle') setBundlePicking(product);
    else onChange(addProductLine(lines, product));
  }

  return (
    <div>
      {lines.length === 0 ? <div style={{ ...S.caption, padding: '6px 0 12px' }}>{t('order.noItems')}</div> : null}
      {lines.map((l) => (
        <div key={l.key} style={S.line}>
          <div style={{ fontWeight: 800 }}>{l.productName}</div>
          {l.kind === 'bundle' ? <div style={S.caption}>{describeComponents(l.components)}</div> : null}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <button type="button" style={S.round} aria-label={l.qty > 1 ? `${l.productName} 減少` : `移除 ${l.productName}`} onClick={() => onChange(setQty(lines, l.key, l.qty - 1))}>
              {l.qty > 1 ? <Minus size={18} /> : <Trash2 size={18} />}
            </button>
            <span style={{ minWidth: 28, textAlign: 'center', fontWeight: 800, fontSize: 17 }}>{l.qty}</span>
            <button type="button" style={S.round} aria-label={`${l.productName} 增加`} onClick={() => onChange(setQty(lines, l.key, l.qty + 1))}>
              <Plus size={18} />
            </button>
            <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, ...S.caption }}>
              {t('order.unitPrice')}
              <input
                type="number" inputMode="numeric" min={0} style={S.price} value={l.unitPrice}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onChange(setUnitPrice(lines, l.key, e.target.value))}
              />
            </label>
          </div>
        </div>
      ))}

      <input style={{ ...S.search, marginTop: 12 }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('order.searchProduct')} />
      <div style={S.pickList}>
        {visible.length === 0 ? <div style={{ ...S.caption, padding: 14 }}>{t('order.noProduct')}</div> : null}
        {visible.map((p) => {
          const available = getStock(p.id);
          return (
            <button key={p.id} type="button" style={S.pickRow} onClick={() => pick(p)}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{p.name}</span>
                <span style={S.caption}>
                  NT${p.price}・{available === null ? t('order.unlimited') : tf('order.available', { n: Math.max(0, available) })}
                </span>
              </span>
              <Plus size={20} />
            </button>
          );
        })}
      </div>

      {bundlePicking ? (
        <BundlePickerModal
          product={bundlePicking}
          products={products}
          cart={[]}
          getStock={getStock}
          allowOver
          onConfirm={(components) => {
            onChange(addProductLine(lines, bundlePicking, makeBundleLine(bundlePicking, components).components));
            setBundlePicking(null);
          }}
          onClose={() => setBundlePicking(null)}
        />
      ) : null}
    </div>
  );
}
