import { useState } from 'react';
import { t, tf } from '../i18n/t.js';
import { CHANNEL_LABELS } from '../lib/salesReport.js';
import { ui, border, shadow, surface } from '../lib/uiPalette.js';

/**
 * 報表頁的兩張卡片：不用開 Excel 就能點錢箱、看商品賣了多少
 * - CashCard：收款方式拆分＋零用金＋錢箱應有（零用金是一天一份，看多天時不顯示）
 * - ProductStatsCard：依類別分組，每個商品賣幾個、現在還剩幾個（可收合）
 * 資料由 salesReport.buildSalesReport 算好傳進來，跟 Excel 同一份。
 */
const S = {
  card: { ...surface.card, boxShadow: shadow.sm, padding: 16 },
  title: { fontWeight: 800, fontSize: 18, color: ui.ink },
  caption: { color: ui.muted, fontWeight: 600, fontSize: 12 },
  row: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8,
    padding: '8px 0', borderBottom: `1px solid ${ui.lineSoft}`,
  },
  amount: { fontWeight: 800, fontSize: 17, whiteSpace: 'nowrap' },
  input: {
    width: '100%', boxSizing: 'border-box', marginTop: 6, minHeight: 44, padding: '10px 12px',
    borderRadius: 10, border: border.solidSm, background: ui.white, color: ui.ink,
    fontSize: 18, fontWeight: 800, fontFamily: 'inherit', textAlign: 'right',
  },
  drawer: {
    marginTop: 12, padding: 12, borderRadius: 12,
    background: ui.teal, border: border.solid, color: ui.ink,
  },
  head: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
    padding: '12px 16px', width: '100%', boxSizing: 'border-box', minHeight: 44,
    border: 'none', background: ui.white, color: ui.ink, cursor: 'pointer',
    fontWeight: 800, fontSize: 17, fontFamily: 'inherit', textAlign: 'left',
  },
  statRow: { display: 'grid', gridTemplateColumns: '1fr auto 52px', gap: '0 12px', alignItems: 'baseline' },
  groupHead: { padding: '6px 8px', background: ui.mint, borderRadius: 8, fontWeight: 800, fontSize: 13 },
  right: { textAlign: 'right', whiteSpace: 'nowrap' },
  stockCol: { width: 52 },
  badge: { display: 'inline-block', fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, border: border.solidSm, background: ui.mint, marginRight: 4 },
};

export function CashCard({ report, showDrawer = true, cashFloat, onSaveCashFloat, readOnly = false }) {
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
    <div style={S.card}>
      <div style={S.title}>{t('closeout.cashTitle')}</div>
      <div style={{ ...S.caption, marginTop: 4 }}>{t('closeout.cashHint')}</div>

      <div style={{ marginTop: 8 }}>
        {onsite.methods.length === 0 ? (
          <div style={{ ...S.caption, padding: '8px 0' }}>{t('closeout.noPayments')}</div>
        ) : (
          onsite.methods.map((p) => (
            <div key={p.name} style={S.row}>
              <div>
                <span style={{ fontWeight: 800, fontSize: 15 }}>{p.isCash ? '💵 ' : '📱 '}{p.name}</span>
                <span style={{ ...S.caption, marginLeft: 6 }}>{tf('closeout.count', { n: p.count })}</span>
              </div>
              <div style={S.amount}>NT${p.amount}</div>
            </div>
          ))
        )}
        <div style={{ ...S.row, borderBottom: 'none' }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>{t('closeout.realTotal')}</div>
          <div style={{ ...S.amount, fontSize: 20 }}>NT${onsite.total}</div>
        </div>
        {discountTotal > 0 ? (
          <div style={S.caption}>🏷️ {tf('closeout.discountNote', { amount: discountTotal })}</div>
        ) : null}
      </div>

      {showDrawer ? (
      <div style={S.drawer}>
        <label style={{ display: 'block', fontWeight: 800, fontSize: 14 }}>
          {t('closeout.floatLabel')}
          <input
            type="text"
            inputMode="numeric"
            value={draft}
            disabled={readOnly}
            placeholder="0"
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            style={{ ...S.input, ...(readOnly ? { background: ui.disabledBg, color: ui.disabledText } : null) }}
          />
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginTop: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{t('closeout.drawerTotal')}</div>
          <div style={{ fontWeight: 800, fontSize: 30, letterSpacing: '-0.02em', lineHeight: 1 }}>NT${drawerTotal}</div>
        </div>
        <div style={{ ...S.caption, color: ui.ink, marginTop: 6 }}>
          {tf('closeout.drawerFormula', { float: floatValue, cash: onsite.cash })}
        </div>
      </div>
      ) : null}
    </div>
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

export function ProductStatsCard({ report }) {
  const [open, setOpen] = useState(false);
  const { groups, totals } = report.products;
  return (
    <div style={{ ...S.card, padding: 0, overflow: 'hidden' }}>
      <button type="button" style={S.head} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{tf('closeout.productsTitle', { n: totals.shipped })}</span>
        <span style={{ fontSize: 13 }}>{open ? `▲ ${t('reports.collapse')}` : `▼ ${t('reports.expand')}`}</span>
      </button>
      {open ? (
        <div style={{ padding: '4px 16px 12px', borderTop: border.solidSm }}>
          <div style={{ ...S.caption, padding: '8px 0' }}>{t('closeout.productsHint')}</div>
          {groups.length === 0 ? <div style={{ ...S.caption, paddingBottom: 4 }}>{t('closeout.noProducts')}</div> : null}
          {groups.map((g) => (
            <div key={g.id ?? 'none'} style={{ marginBottom: 12 }}>
              <div style={{ ...S.statRow, ...S.groupHead }}>
                <span>{g.name}</span>
                <span style={S.right}>{tf('closeout.groupQty', { n: g.subtotal.shipped })}</span>
                <span style={{ ...S.right, ...S.stockCol }}>{t('closeout.colStock')}</span>
              </div>
              {g.rows.map((p) => {
                const note = channelNote(p);
                return (
                  <div key={p.key} style={{ ...S.statRow, padding: '8px', borderTop: `1px solid ${ui.lineSoft}` }}>
                    <span style={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>
                      {p.isBundle ? <span style={S.badge}>{t('sales.bundleBadge')}</span> : null}
                      {p.name}
                      {note ? <span style={{ ...S.caption, display: 'block', marginTop: 2 }}>{note}</span> : null}
                    </span>
                    <span style={{ ...S.right, fontWeight: 800, fontSize: 16 }}>{p.shipped}</span>
                    <span style={{ ...S.right, ...S.stockCol, fontWeight: 700, fontSize: 14 }}>{stockLabel(p.stock)}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
