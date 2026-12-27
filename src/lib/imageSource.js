/**
 * 商品圖片來源（v1.2.0 資安修補）
 *
 * 只接受在 App 內上傳的圖片（fileToDataUrl 產生的 data:image/...;base64）。
 * 外部網址會讓對方知道使用者的 IP 和開啟時間，所以不顯示。資料庫裡的舊值不會被刪掉。
 * public/_headers 的 CSP img-src 也同步收緊，兩邊要一起改。
 */
const UPLOADED_IMAGE = /^data:image\/(?:jpeg|png|webp|gif);base64,/i;

/** 可以顯示就回傳原值，不行就回傳 null */
export function safeImageSrc(value) {
  return typeof value === 'string' && UPLOADED_IMAGE.test(value) ? value : null;
}
