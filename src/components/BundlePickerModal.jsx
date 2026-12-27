import { useMemo, useState } from 'react';
import { t, tf } from '../i18n/t.js';
import { CircleCheck, Minus } from 'lucide-react';
import Button from './Button.jsx';
import Sheet from './Sheet.jsx';
import { useRegion } from '../lib/useRegion.js';
import { icon, kit, radius, ui } from '../lib/uiPalette.js';
import { remainingStock } from '../lib/cart.js';

/**
 * 套組選款彈窗
 * - 每個欄位列出可選商品與剩餘庫存，售完的變灰
 * - 每欄選滿打勾，全部選滿「加入購物車」才能按
 * - 固定內容物（欄位只有 1 個可選商品）自動選好
 * - 庫存合併檢查：單賣行、購物車裡其他套組、這個視窗內其他欄位選的，全部合併計算
 * - allowOver（訂單表單用）：訂單已經成立，賣完也要能選，由表單提醒超量
 */
const optionStyle = (picked, off) => ({
  minHeight: 50, padding: '6px 14px', borderRadius: radius.md, textAlign: 'left', fontSize: 15, fontWeight: 700, color: off ? ui.disabledText : ui.ink,
  background: picked ? ui.greenSoft : off ? ui.disabledBg : ui.fill, border: `2px solid ${picked ? ui.green : 'transparent'}`,
  cursor: off ? 'not-allowed' : 'pointer', display: 'inline-flex', flexDirection: 'column', justifyContent: 'center',
});

function initialPicks(slots, poolOf) {
  const picks = {};
  for (const slot of slots) {
    const pool = poolOf(slot);
    picks[slot.id] = {};
    if (pool.length === 1) picks[slot.id][pool[0].id] = Math.max(1, slot.pickQty ?? 1);
  }
  return picks;
}

export default function BundlePickerModal({ product, products, cart, getStock, onConfirm, onClose, allowOver = false }) {
  const { price } = useRegion();
  const slots = useMemo(() => (Array.isArray(product?.bundleSlots) ? product.bundleSlots : []), [product]);
  const productsById = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);

  const poolOf = (slot) => (slot.poolProductIds ?? [])
    .map((id) => productsById.get(id))
    .filter((p) => p && !p.archived && (p.type ?? 'single') === 'single');

  const [picks, setPicks] = useState(() => initialPicks(slots, poolOf));

  // 這個視窗內已選的用量（所有欄位合併）
  const pickedUsage = useMemo(() => {
    const m = new Map();
    for (const slotPicks of Object.values(picks)) {
      for (const [pid, n] of Object.entries(slotPicks)) m.set(pid, (m.get(pid) ?? 0) + n);
    }
    return m;
  }, [picks]);

  const bundleRemaining = remainingStock(product.id, cart, getStock);
  const bundleSoldOut = !allowOver && typeof bundleRemaining === 'number' && bundleRemaining < 1;

  const countInSlot = (slotId) => Object.values(picks[slotId] ?? {}).reduce((s, n) => s + n, 0);
  const allFilled = slots.length > 0 && slots.every((s) => countInSlot(s.id) >= Math.max(1, s.pickQty ?? 1));

  function remainingFor(pid) {
    return remainingStock(pid, cart, getStock, { extraUsage: pickedUsage });
  }

  function pick(slot, pid) {
    const need = Math.max(1, slot.pickQty ?? 1);
    if (countInSlot(slot.id) >= need) return;
    const rem = remainingFor(pid);
    if (!allowOver && typeof rem === 'number' && rem < 1) return;
    const cur = picks[slot.id]?.[pid] ?? 0;
    if (cur >= 1 && slot.allowDuplicate === false) return;
    setPicks((prev) => ({ ...prev, [slot.id]: { ...(prev[slot.id] ?? {}), [pid]: cur + 1 } }));
  }

  function unpick(slot, pid) {
    const cur = picks[slot.id]?.[pid] ?? 0;
    if (cur <= 0) return;
    setPicks((prev) => {
      const next = { ...(prev[slot.id] ?? {}) };
      if (cur - 1 <= 0) delete next[pid];
      else next[pid] = cur - 1;
      return { ...prev, [slot.id]: next };
    });
  }

  function confirm() {
    if (!allFilled || bundleSoldOut) return;
    const merged = new Map();
    for (const slotPicks of Object.values(picks)) {
      for (const [pid, n] of Object.entries(slotPicks)) {
        const cur = merged.get(pid) ?? { productId: pid, productName: productsById.get(pid)?.name ?? pid, qty: 0 };
        cur.qty += n;
        merged.set(pid, cur);
      }
    }
    onConfirm([...merged.values()]);
  }

  return (
    <Sheet
      title={product.name} subtitle={`${t('bundle.title')}・${price(product.price)}`} onClose={onClose} zIndex={2100}
      footer={<Button variant="cta" size="lg" block disabled={!allFilled || bundleSoldOut} onClick={confirm}>{t('bundle.add')}</Button>}
    >
      {bundleSoldOut ? <div style={kit.notice('warn')}>{t('bundle.bundleSoldOut')}</div> : null}
      {slots.map((slot) => {
        const need = Math.max(1, slot.pickQty ?? 1);
        const got = countInSlot(slot.id);
        const pool = poolOf(slot);
        const fixed = pool.length === 1;
        return (
          <div key={slot.id} style={kit.row}>
            <div style={kit.split}>
              <b style={{ fontSize: 16, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {got >= need ? <CircleCheck size={icon.button} color={ui.green} /> : null}{slot.label || t('bundle.contents')}
              </b>
              <span style={kit.caption}>{fixed ? t('bundle.fixed') : `${tf('bundle.pickN', { n: need })}（${got}/${need}）`}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {pool.map((p) => {
                const cnt = picks[slot.id]?.[p.id] ?? 0;
                const rem = remainingFor(p.id);
                const soldOut = !allowOver && typeof rem === 'number' && rem < 1 && cnt === 0;
                return (
                  <div key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <button type="button" aria-pressed={cnt > 0} style={optionStyle(cnt > 0, soldOut)} disabled={soldOut || fixed} onClick={() => pick(slot, p.id)}>
                      <span>{p.name}{cnt > 0 ? ` ×${cnt}` : ''}</span>
                      <span style={{ ...kit.caption, color: 'inherit' }}>
                        {typeof rem === 'number' ? (rem < 1 && cnt === 0 ? t('bundle.soldOut') : tf('bundle.remaining', { n: rem })) : t('bundle.unlimited')}
                      </span>
                    </button>
                    {cnt > 0 && !fixed ? (
                      <button type="button" style={{ ...kit.iconBtn, background: ui.fill }} onClick={() => unpick(slot, p.id)} aria-label={tf('common.minusOne', { name: p.name })}><Minus size={icon.button} /></button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}
