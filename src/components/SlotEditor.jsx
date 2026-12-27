import { t } from '../i18n/t.js';
import { Plus } from 'lucide-react';
import Button from './Button.jsx';
import { icon, kit } from '../lib/uiPalette.js';
import { useRegion } from '../lib/useRegion.js';
import { makeEmptySlot } from '../lib/slots.js';

/**
 * 「欄位」編輯器：合購折扣的 slots 與套組活動的 bundleSlots 共用。
 * 每個欄位：標題、要選幾件（qtyKey：'qty' 或 'pickQty'）、可選商品（可依類別全選）。
 * products 只應傳入 type === 'single' 且未封存的商品（套組不能包套組）。
 */
export default function SlotEditor({ slots, onChange, products = [], categories = [], qtyKey = 'qty' }) {
  const { price } = useRegion();
  const list = Array.isArray(slots) ? slots : [];

  function update(idx, patch) {
    onChange(list.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function togglePool(idx, productId) {
    const slot = list[idx];
    const pool = slot.poolProductIds ?? [];
    const next = pool.includes(productId) ? pool.filter((id) => id !== productId) : [...pool, productId];
    update(idx, { poolProductIds: next });
  }

  function selectCategory(idx, catId) {
    const slot = list[idx];
    const ids = products.filter((p) => (p.categoryIds ?? []).includes(catId)).map((p) => p.id);
    const pool = slot.poolProductIds ?? [];
    const allIn = ids.length > 0 && ids.every((id) => pool.includes(id));
    const next = allIn ? pool.filter((id) => !ids.includes(id)) : Array.from(new Set([...pool, ...ids]));
    update(idx, { poolProductIds: next });
  }

  return (
    <div>
      {list.map((slot, idx) => {
        const pool = slot.poolProductIds ?? [];
        return (
          <div key={slot.id ?? idx} style={{ ...kit.card, padding: 12, marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <label style={{ ...kit.label, flex: '1 1 160px' }}>{t('slot.label')}
                <input
                  value={slot.label ?? ''}
                  onChange={(e) => update(idx, { label: e.target.value })}
                  placeholder={t('slot.labelPlaceholder')}
                  style={kit.input}
                />
              </label>
              <label style={{ ...kit.label, flex: '0 0 110px' }}>{t('slot.qty')}
                <input
                  type="number"
                  min={1}
                  value={slot[qtyKey] ?? 1}
                  onChange={(e) => update(idx, { [qtyKey]: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  style={kit.input}
                />
              </label>
              <Button variant="destructive" size="sm" onClick={() => onChange(list.filter((_, i) => i !== idx))}>{t('slot.remove')}</Button>
            </div>

            <div style={{ marginTop: 12 }}>
              <div style={kit.label}>{t('slot.pool')}（{pool.length}）</div>
              {categories.length > 0 ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                  <span style={kit.caption}>{t('slot.selectByCategory')}</span>
                  {categories.map((c) => (
                    <button key={c.id} type="button" style={kit.chip(false)} onClick={() => selectCategory(idx, c.id)}>
                      {c.name}
                    </button>
                  ))}
                  <button type="button" style={kit.chip(false)} onClick={() => update(idx, { poolProductIds: [] })}>
                    {t('slot.clear')}
                  </button>
                </div>
              ) : null}
              {products.length === 0 ? (
                <div style={kit.caption}>{t('slot.noProducts')}</div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 4px 4px 0' }}>
                  {products.map((p) => (
                    <button key={p.id} type="button" style={kit.chip(pool.includes(p.id))} onClick={() => togglePool(idx, p.id)}>
                      {p.name}
                      <span style={{ fontSize: 13, fontWeight: 500 }}>{price(p.price)}</span>
                    </button>
                  ))}
                </div>
              )}
              {pool.length === 1 ? <div style={{ ...kit.caption, marginTop: 6 }}>{t('slot.fixedHint')}</div> : null}
            </div>
          </div>
        );
      })}
      <Button variant="secondary" leftIcon={<Plus size={icon.button} />} onClick={() => onChange([...list, makeEmptySlot(qtyKey)])}>{t('slot.add')}</Button>
    </div>
  );
}
