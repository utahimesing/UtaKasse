import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import BundlePickerModal from './BundlePickerModal.jsx';
import Stepper from './Stepper.jsx';
import { t, tf } from '../i18n/t.js';
import { border, icon, kit, radius, ui } from '../lib/uiPalette.js';
import { useRegion } from '../lib/useRegion.js';
import { describeComponents, makeBundleLine } from '../lib/cart.js';
import { availableOf } from '../lib/inventory.js';
import { addProductLine, setQty, setUnitPrice } from '../lib/orderDraft.js';

/**
 * 訂單商品編輯（手動預購、電商登記共用）
 * 上面是已加入的商品（數量、單價可改），下面點一下商品就加入。
 * 不會擋超量：訂單可能已經成立了，由外層表單顯示提醒。
 */
const pickRow = {
  ...kit.split, width: '100%', minHeight: 54, padding: '6px 12px', border: 'none', borderBottom: border.line,
  background: 'transparent', color: ui.ink, textAlign: 'left', cursor: 'pointer',
};

export default function OrderItemsEditor({ lines, onChange, products, reservations }) {
  const { price } = useRegion();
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
      {lines.length === 0 ? <div style={{ ...kit.caption, padding: '6px 0 12px' }}>{t('order.noItems')}</div> : null}
      {lines.map((l) => (
        <div key={l.key} style={{ ...kit.row, padding: '10px 0' }}>
          <b style={{ fontSize: 16 }}>{l.productName}</b>
          {l.kind === 'bundle' ? <div style={kit.caption}>{describeComponents(l.components)}</div> : null}
          <div style={{ ...kit.split, marginTop: 6 }}>
            <Stepper name={l.productName} value={l.qty} onDec={() => onChange(setQty(lines, l.key, l.qty - 1))} onInc={() => onChange(setQty(lines, l.key, l.qty + 1))} />
            <label style={{ ...kit.caption, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {t('order.unitPrice')}
              <input
                type="number" inputMode="numeric" min={0} style={{ ...kit.input, width: 92, marginTop: 0, textAlign: 'right' }} value={l.unitPrice}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onChange(setUnitPrice(lines, l.key, e.target.value))}
              />
            </label>
          </div>
        </div>
      ))}

      <input type="search" aria-label={t('order.searchProduct')} style={{ ...kit.input, marginTop: 12 }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('order.searchProduct')} />
      <div style={{ border: border.line, borderRadius: radius.lg, marginTop: 8, maxHeight: 280, overflowY: 'auto' }}>
        {visible.length === 0 ? <div style={{ ...kit.caption, padding: 14 }}>{t('order.noProduct')}</div> : null}
        {visible.map((p) => {
          const available = getStock(p.id);
          return (
            <button key={p.id} type="button" style={pickRow} onClick={() => pick(p)}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{p.name}</span>
                <span style={kit.caption}>
                  {price(p.price)}・{available === null ? t('order.unlimited') : tf('order.available', { n: Math.max(0, available) })}
                </span>
              </span>
              <Plus size={icon.button} color={ui.green} style={{ flexShrink: 0 }} />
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
