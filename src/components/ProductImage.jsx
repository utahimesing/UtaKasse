import { safeImageSrc } from '../lib/imageSource.js';
import { ui } from '../lib/uiPalette.js';

/** 商品名第一個字；結尾是英文或數字就一起帶上，「海報A」「海報B」才分得出來 */
function initials(name) {
  const text = String(name ?? '').trim();
  const first = Array.from(text)[0] ?? '';
  const tail = text.length > 1 ? text.match(/[A-Za-z0-9]{1,2}$/)?.[0] ?? '' : '';
  return /[A-Za-z0-9]/.test(first) ? first : first + tail;
}

/** 商品照片；沒有照片時用商品顏色的淡色底＋商品名的縮寫 */
export default function ProductImage({ product, ratio = '1 / 0.86', letterSize = 30, style }) {
  const src = safeImageSrc(product?.imageUrl);
  return (
    <span style={{ position: 'relative', display: 'grid', placeItems: 'center', width: '100%', aspectRatio: ratio, overflow: 'hidden', background: ui.white, ...style }}>
      {src ? (
        <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <>
          {/* 顏色只用 35% 濃度，任何色碼上面的字都看得清楚 */}
          <span style={{ position: 'absolute', inset: 0, background: product?.color || ui.fill, opacity: 0.35 }} />
          <span aria-hidden="true" style={{ position: 'relative', fontWeight: 800, fontSize: letterSize, color: ui.ink, opacity: 0.75 }}>{initials(product?.name)}</span>
        </>
      )}
    </span>
  );
}
