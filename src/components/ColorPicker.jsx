import { tf } from '../i18n/t.js';
import { PRODUCT_COLOR_PRESETS, ui } from '../lib/uiPalette.js';

/** 商品顏色（沒有照片時當底色） */
export default function ColorPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {PRODUCT_COLOR_PRESETS.map((c, i) => (
        <button
          key={c} type="button" aria-label={tf('common.colorN', { v: i + 1 })} aria-pressed={value === c} onClick={() => onChange(c)}
          style={{ width: 44, height: 44, padding: 6, border: 'none', background: 'transparent', cursor: 'pointer' }}
        >
          <span style={{ display: 'block', width: 32, height: 32, borderRadius: 16, boxSizing: 'border-box', background: c, boxShadow: value === c ? `0 0 0 2px ${ui.white}, 0 0 0 5px ${ui.green}` : 'none' }} />
        </button>
      ))}
    </div>
  );
}
