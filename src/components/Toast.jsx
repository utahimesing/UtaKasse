import { CircleAlert, CircleCheck } from 'lucide-react';
import { icon, radius, ui } from '../lib/uiPalette.js';

/**
 * variant：'info'（預設）｜'success'（墨綠＋勾）｜'error'（紅＋驚嘆號）
 * 顯示時間由 useToast 控制，這裡只負責畫。
 */
const variants = {
  info:    { background: ui.ink },
  success: { background: ui.green, Icon: CircleCheck },
  error:   { background: ui.red, Icon: CircleAlert },
};

export default function Toast({ message, visible, variant = 'info' }) {
  if (!message || !visible) return null;
  const { background, Icon } = variants[variant] ?? variants.info;
  return (
    <div
      role="status"
      style={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: 9999,
        bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))', // 在底部分頁上方，不蓋住分頁
        boxSizing: 'border-box', width: 'max-content', maxWidth: 'calc(100vw - 32px)', padding: '12px 16px',
        display: 'flex', alignItems: 'center', gap: 8, borderRadius: radius.lg, background, color: ui.white, fontWeight: 700, fontSize: 15,
        pointerEvents: 'none', // 提醒會疊在結帳按鈕上，不能擋住點擊
      }}
    >
      {Icon ? <Icon size={icon.button} style={{ flexShrink: 0 }} /> : null}
      <span>{message}</span>
    </div>
  );
}
