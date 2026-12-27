import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n/t.js';
import { border, icon, kit, radius, ui } from '../lib/uiPalette.js';

const openSheets = []; // 疊了好幾層時，Esc 只關最上面那一層

/**
 * 底部抽屜：結帳、選款、取件、各種表單都用這一個。
 * - full：拉到接近滿版（結帳用），否則依內容高度
 * - backdropClose：點外面會不會關。有輸入內容的表單要設 false，避免誤觸整張不見
 */
export default function Sheet({ title, subtitle, onClose, closeDisabled = false, backdropClose = true, full = false, zIndex = 2000, footer, children }) {
  const panelRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current = closeDisabled ? null : onClose;
  });

  useEffect(() => {
    const id = {};
    const before = document.activeElement;
    openSheets.push(id);
    panelRef.current?.focus({ preventScroll: true });
    function onKey(e) {
      if (e.key === 'Escape' && openSheets.at(-1) === id) closeRef.current?.();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openSheets.splice(openSheets.indexOf(id), 1);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(10,21,18,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={backdropClose && !closeDisabled ? onClose : undefined}
    >
      <div
        ref={panelRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 640, boxSizing: 'border-box', height: full ? 'calc(100dvh - 12px)' : undefined, maxHeight: full ? undefined : '92dvh',
          display: 'flex', flexDirection: 'column', background: ui.white, color: ui.ink,
          borderRadius: `${radius.xl}px ${radius.xl}px 0 0`, overflow: 'hidden',
        }}
      >
        <div style={{ ...kit.split, padding: '8px 8px 4px 18px', flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ ...kit.h2, fontSize: 19 }}>{title}</h2>
            {subtitle ? <div style={kit.caption}>{subtitle}</div> : null}
          </div>
          <button type="button" style={kit.iconBtn} onClick={onClose} disabled={closeDisabled} aria-label={t('common.close')}>
            <X size={icon.nav} />
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '6px 18px 18px' }}>{children}</div>
        {footer ? (
          <div style={{ flexShrink: 0, borderTop: border.line, padding: '12px 18px max(14px, env(safe-area-inset-bottom, 14px))' }}>{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
