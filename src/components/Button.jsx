import { forwardRef } from 'react';
import { buttonVariants, radius } from '../lib/uiPalette.js';

const sizes = {
  sm: { fontSize: 14, padding: '8px 14px', minHeight: 44 },
  md: { fontSize: 15, padding: '10px 16px', minHeight: 46 },
  lg: { fontSize: 18, padding: '12px 18px', minHeight: 54, borderRadius: radius.lg, fontWeight: 800 },
};

const base = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
  boxSizing: 'border-box', borderRadius: radius.md, fontFamily: 'inherit', fontWeight: 700, lineHeight: 1.25, cursor: 'pointer',
};

function Spinner() {
  return (
    <span style={{
      width: 16, height: 16, borderRadius: '50%', flexShrink: 0, border: '2px solid currentColor',
      borderTopColor: 'transparent', animation: 'spin 0.7s linear infinite',
    }} />
  );
}

/**
 * variant：cta（橘，一個畫面最多一顆）｜primary（墨綠實心）｜secondary（墨綠外框）
 *          ｜destructive（紅外框）｜destructiveFilled（紅實心，二次確認用）
 */
const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled = false, block = false, leftIcon, children, style, ...props },
  ref,
) {
  const off = disabled || loading;
  return (
    <button
      ref={ref} type="button" disabled={off}
      style={{ ...base, ...sizes[size], ...buttonVariants[off ? 'disabled' : variant], ...(block ? { width: '100%' } : null), ...style }}
      {...props}
    >
      {loading ? <Spinner /> : leftIcon}
      {children}
    </button>
  );
});

export default Button;
