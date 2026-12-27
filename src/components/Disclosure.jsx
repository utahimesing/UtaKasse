import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { border, icon, kit, radius, ui } from '../lib/uiPalette.js';

/** 可收合的區塊：次要功能（CSV 匯入）和很長的清單（交易明細）用 */
export default function Disclosure({ title, note, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ border: border.line, borderRadius: radius.lg }}>
      <button
        type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        style={{ ...kit.split, width: '100%', minHeight: 54, padding: '8px 14px 8px 16px', border: 'none', borderRadius: radius.lg, background: 'transparent', color: ui.ink, cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ minWidth: 0 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>{title}</span>
          {note ? <span style={{ ...kit.caption, marginLeft: 8 }}>{note}</span> : null}
        </span>
        <ChevronDown size={icon.button} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open ? <div style={{ padding: '4px 16px 16px' }}>{children}</div> : null}
    </div>
  );
}
