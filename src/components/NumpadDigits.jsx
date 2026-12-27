import { t } from '../i18n/t.js';
import { Delete } from 'lucide-react';
import { icon, radius, ui } from '../lib/uiPalette.js';

const btn = {
  minHeight: 48, padding: 0, border: 'none', borderRadius: radius.md, background: ui.fill, color: ui.ink,
  fontSize: 21, fontWeight: 700, cursor: 'pointer', display: 'grid', placeItems: 'center',
};
const KEYS = ['7', '8', '9', 'back', '4', '5', '6', '00', '1', '2', '3', '0'];
const MAX_DIGITS = 7;

/** 數字盤。value 是字串，按鍵後把新的字串交給 onChange */
export default function NumpadDigits({ value, onChange }) {
  function press(key) {
    if (key === 'back') onChange(value.length > 1 ? value.slice(0, -1) : '0');
    else onChange(String(Number(`${value}${key}`)).slice(0, MAX_DIGITS));
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
      {KEYS.map((k) => (
        <button key={k} type="button" style={btn} onClick={() => press(k)} aria-label={k === 'back' ? t('common.backspace') : k}>
          {k === 'back' ? <Delete size={icon.nav} /> : k}
        </button>
      ))}
    </div>
  );
}
