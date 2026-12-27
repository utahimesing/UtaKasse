import { ui, border, shadow } from '../lib/uiPalette.js';

/**
 * Toast（Neo-Brutalism）
 * variant: 'info'（白底黑字，預設）| 'success'（青綠底黑字）| 'error'（--rose 底白字，錯誤訊息專用）
 * 顯示時間由 useToast 控制（visible 會在 duration 後自動變 false），這裡只負責畫。
 */
const variants = {
  info:    { background: ui.white, color: ui.ink },
  success: { background: ui.teal,  color: ui.ink },
  error:   { background: ui.rose,  color: ui.white },
};

const base = {
  position: 'fixed',
  left: '50%',
  // 放在底部 Nav 上方（Nav 高 62＋底距 10＋陰影 5），避免蓋住 tab
  bottom: 'calc(92px + env(safe-area-inset-bottom, 0px))',
  transform: 'translateX(-50%)',
  padding: '12px 16px',
  border: border.solid,
  borderRadius: 10,
  boxShadow: shadow.sm,
  fontWeight: 700,
  fontSize: 13,
  zIndex: 9999,
  maxWidth: 'calc(100vw - 32px)',
  width: 'max-content',
  textAlign: 'center',
  pointerEvents: 'none', // 收銀台的提醒會疊在結帳按鈕上，不能擋住點擊
};

export default function Toast({ message, visible, variant = 'info' }) {
  if (!message || !visible) return null;
  return (
    <div style={{ ...base, ...(variants[variant] ?? variants.info) }} role="status">
      {message}
    </div>
  );
}
