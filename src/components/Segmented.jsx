import { radius, ui } from '../lib/uiPalette.js';

/** 二選一／三選一的切換。items：[{ key, label }] */
export default function Segmented({ items, value, onChange, style }) {
  return (
    <div style={{ display: 'flex', padding: 3, borderRadius: radius.lg, background: ui.fill, ...style }}>
      {items.map((it) => {
        const active = it.key === value;
        return (
          <button
            key={it.key} type="button" aria-pressed={active} onClick={() => onChange(it.key)}
            style={{
              flex: 1, minHeight: 44, padding: '0 8px', border: 'none', borderRadius: radius.md, fontSize: 15, cursor: 'pointer',
              fontWeight: active ? 700 : 500, background: active ? ui.green : 'transparent', color: active ? ui.white : ui.ink,
            }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
