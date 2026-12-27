import { tf } from '../i18n/t.js';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { icon, kit, ui } from '../lib/uiPalette.js';

/** 數量加減。removeAtOne：剩 1 個時，減號變成移除 */
export default function Stepper({ name = '', value, onDec, onInc, canInc = true, removeAtOne = true }) {
  const btn = (off) => ({ ...kit.iconBtn, background: ui.fill, color: off ? ui.disabledText : ui.ink, opacity: off ? 0.5 : 1 });
  const removing = value <= 1 && removeAtOne;
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
      <button type="button" style={btn(value <= 1 && !removing)} disabled={value <= 1 && !removing} onClick={onDec} aria-label={removing ? tf('common.removeItem', { name }) : tf('common.minusOne', { name })}>
        {removing ? <Trash2 size={icon.button} /> : <Minus size={icon.button} />}
      </button>
      <span style={{ minWidth: 36, textAlign: 'center', fontWeight: 800, fontSize: 17 }}>{value}</span>
      <button type="button" style={btn(!canInc)} disabled={!canInc} onClick={onInc} aria-label={tf('common.plusOne', { name })}>
        <Plus size={icon.button} />
      </button>
    </div>
  );
}
