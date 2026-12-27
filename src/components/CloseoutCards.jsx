import { useState } from 'react';
import { t, tf } from '../i18n/t.js';
import { CHANNEL_LABELS } from '../lib/salesReport.js';
import { Banknote, Smartphone } from 'lucide-react';
import Disclosure from './Disclosure.jsx';
import { money } from '../lib/money.js';
import { useRegion } from '../lib/useRegion.js';
import { icon, kit, radius, ui } from '../lib/uiPalette.js';

/**
 * 報表頁的三個區塊：不用開 Excel 就能點錢箱、看商品賣了多少
 * - CashCard：收款方式拆分＋零用金＋錢箱應有（零用金是一天一份，看多天時不顯示）
 * - TopProducts：賣最多的 5 個商品
 * - ProductStatsCard：依類別分組，每個商品賣幾個、現在還剩幾個（可收合）
 * 資料由 salesReport.buildSalesReport 算好傳進來，跟 Excel 同一份。
 */
const stat = { display: 'grid', gridTemplateColumns: '1fr auto 52px', gap: '0 12px', alignItems: 'baseline' };
const right = { textAlign: 'right', whiteSpace: 'nowrap' };

export function CashCard({ report, showDrawer = true, cashFloat, onSaveCashFloat, readOnly = false }) {
  const { price } = useRegion();
  // 輸入中的草稿；離開輸入框或按 Enter 才存。父層用 key（場次＋日期）讓切換時重置。
  const [draft, setDraft] = useState(cashFloat == null ? '' : String(cashFloat));
  const floatValue = Math.max(0, parseInt(draft, 10) || 0);
  const { onsite, discountTotal } = report;
  const drawerTotal = floatValue + onsite.cash;

  function commit() {
    const saved = cashFloat ?? 0;
    if (floatValue !== saved || (cashFloat == null && draft !== '')) onSaveCashFloat?.(floatValue);
  }

  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={kit.h2}>{t('closeout.cashTitle')}</h2>
      <div style={kit.caption}>{t('closeout.cashHint')}</div>
      {onsite.methods.length === 0 ? <div style={{ ...kit.caption, padding: '10px 0' }}>{t('closeout.noPayments')}</div> : null}
      {onsite.methods.map((p) => {
        const Icon = p.isCash ? Banknote : Smartphone;
        return (
          <div key={p.name} style={{ ...kit.split, ...kit.row, padding: '10px 0' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Icon size={icon.button} color={ui.green} /><b>{p.name}</b><span style={kit.caption}>{tf('closeout.count', { n: p.count })}</span>
            </span>
            <b style={{ fontSize: 17 }}>{price(p.amount)}</b>
          </div>
        );
      })}
      {discountTotal > 0 ? <div style={{ ...kit.caption, marginTop: 8 }}>{tf('closeout.discountNote', { amount: price(discountTotal) })}</div> : null}

      {showDrawer ? (
        <div style={{ ...kit.notice('info'), marginTop: 12, padding: 14 }}>
          <label style={{ ...kit.split, fontWeight: 700 }}>
            {t('closeout.floatLabel')}
            <input
              type="text" inputMode="numeric" value={draft} disabled={readOnly} placeholder="0"
              onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
              onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              style={{ ...kit.input, width: 120, flexShrink: 0, marginTop: 0, fontWeight: 700, fontSize: 18, textAlign: 'right', ...(readOnly ? { background: ui.disabledBg, color: ui.disabledText } : null) }}
            />
          </label>
          <div style={{ ...kit.split, alignItems: 'baseline', marginTop: 12 }}>
            <b style={{ fontSize: 16 }}>{t('closeout.drawerTotal')}</b>
            <b style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.1 }}>{price(drawerTotal)}</b>
          </div>
          <div style={kit.caption}>{tf('closeout.drawerFormula', { float: price(floatValue), cash: price(onsite.cash) })}</div>
        </div>
      ) : null}
    </section>
  );
}

/** 只有一種來源時不寫，避免每列都重複同一句話 */
function channelNote(row) {
  const parts = [
    [CHANNEL_LABELS.onsite, row.onsite],
    [CHANNEL_LABELS.preorder, row.preorder],
    [CHANNEL_LABELS.online, row.online],
    [t('closeout.inBundle'), row.inBundle],
  ].filter(([, n]) => n > 0);
  const onlyOnsite = parts.length === 1 && row.onsite > 0;
  return onlyOnsite ? '' : parts.map(([label, n]) => `${label} ${n}`).join('・');
}

function stockLabel(stock) {
  if (stock === undefined) return '—';
  if (stock === null) return t('closeout.unlimited');
  return stock === 0 ? t('product.soldOut') : stock;
}

/** 賣最多的 5 個商品（依交出去的數量，套組算在裡面的商品） */
export function TopProducts({ report }) {
  const rows = report.products.groups
    .flatMap((g) => g.rows)
    .filter((p) => !p.isBundle)
    .sort((a, b) => b.shipped - a.shipped)
    .slice(0, 5);
  if (rows.length < 2) return null;
  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={{ ...kit.h2, marginBottom: 8 }}>{t('closeout.topTitle')}</h2>
      {rows.map((p) => (
        <div key={p.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr) 36px', gap: 10, alignItems: 'center', padding: '5px 0' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
          <span style={{ height: 12, borderRadius: radius.sm, background: ui.fill, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${(p.shipped / rows[0].shipped) * 100}%`, borderRadius: radius.sm, background: ui.green }} />
          </span>
          <b style={right}>{money(p.shipped)}</b>
        </div>
      ))}
    </section>
  );
}

export function ProductStatsCard({ report }) {
  const { groups, totals } = report.products;
  return (
    <Disclosure title={t('closeout.productsTitle')} note={tf('closeout.groupQty', { n: money(totals.shipped) })}>
      <div style={{ ...kit.caption, paddingBottom: 8 }}>{groups.length === 0 ? t('closeout.noProducts') : t('closeout.productsHint')}</div>
      {groups.map((g) => (
        <div key={g.id ?? 'none'} style={{ marginBottom: 14 }}>
          <div style={{ ...stat, padding: '6px 8px', background: ui.greenSoft, borderRadius: radius.sm, fontWeight: 700, fontSize: 14 }}>
            <span>{g.name}</span>
            <span style={right}>{tf('closeout.groupQty', { n: money(g.subtotal.shipped) })}</span>
            <span style={right}>{t('closeout.colStock')}</span>
          </div>
          {g.rows.map((p) => {
            const note = channelNote(p);
            return (
              <div key={p.key} style={{ ...stat, ...kit.row, padding: '8px' }}>
                <span style={{ fontWeight: 700, wordBreak: 'break-word' }}>
                  {p.isBundle ? <span style={{ ...kit.tag(), marginRight: 6 }}>{t('sales.bundleBadge')}</span> : null}
                  {p.name}
                  {note ? <span style={{ ...kit.caption, display: 'block' }}>{note}</span> : null}
                </span>
                <b style={{ ...right, fontSize: 17 }}>{money(p.shipped)}</b>
                <span style={right}>{stockLabel(p.stock)}</span>
              </div>
            );
          })}
        </div>
      ))}
    </Disclosure>
  );
}
