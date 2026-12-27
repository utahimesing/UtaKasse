/**
 * UtaKasse UI 色板 v5 — 墨綠（v2.0.0）
 * 原則：白底、細線、墨綠當主色；橘色只給「一個畫面最重要的那顆按鈕」。
 * CSS 端對應：src/index.css 的 :root 變數。規格：docs/specs/UtaKasse_StyleSpec_v2.0.md
 */

// ─── 色板 ───────────────────────────────────────────────
export const ui = {
  green:      '#174A41',   // 主色：選中的分頁與標籤、次要的實心按鈕
  greenSoft:  '#E6EFEB',   // 已加入購物車、成功訊息底色
  orange:     '#FF9F1C',   // 只給主要按鈕與數量徽章，上面一律深色字
  orangeSoft: '#FFF1DC',   // 提醒底色（贈品、庫存不夠）
  white:      '#FFFFFF',
  fill:       '#F0F4F2',   // 淺灰綠：未選中的標籤、數字鍵、說明區塊
  ink:        '#16211E',   // 主要文字
  muted:      '#53625D',   // 次要文字
  line:       '#DDE5E1',   // 分隔線、卡片框
  lineStrong: '#82938D',   // 輸入框與外框按鈕的線（要看得出可以點）
  low:        '#A84300',   // 快賣完
  red:        '#B3261E',   // 刪除、作廢、錯誤
  redSoft:    '#FBEAE8',
  disabledBg:   '#E4EAE7',
  disabledText: '#66736E',
};

export const radius = { sm: 6, md: 10, lg: 12, xl: 20, pill: 999 };

// 圖示只用這三種大小：分頁 24、按鈕 20、文字旁 16
export const icon = { nav: 24, button: 20, inline: 16 };

export const border = {
  line:   `1px solid ${ui.line}`,
  strong: `1.5px solid ${ui.lineStrong}`,
  green:  `1.5px solid ${ui.green}`,
  red:    `1.5px solid ${ui.red}`,
};

// ─── 按鈕 ───────────────────────────────────────────────
export const buttonVariants = {
  cta:         { background: ui.orange, color: ui.ink,   border: `1.5px solid ${ui.orange}` },
  primary:     { background: ui.green,  color: ui.white, border: border.green },
  secondary:   { background: ui.white,  color: ui.green, border: border.green },
  destructive: { background: ui.white,  color: ui.red,   border: border.red },
  destructiveFilled: { background: ui.red, color: ui.white, border: border.red },
  disabled:    { background: ui.disabledBg, color: ui.disabledText, border: `1.5px solid ${ui.disabledBg}`, cursor: 'not-allowed' },
};

// ─── 常用樣式：各頁共用，不要自己再寫一份 ─────────────────
const chipBase = {
  flex: '0 0 auto', minHeight: 44, padding: '0 16px', borderRadius: radius.pill, fontSize: 15,
  fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap', border: '1.5px solid transparent',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
};
const TAGS = {
  green:  { background: ui.green, color: ui.white },
  soft:   { background: ui.greenSoft, color: ui.green },
  warn:   { background: ui.orangeSoft, color: ui.low },
  grey:   { background: ui.fill, color: ui.muted },
  red:    { background: ui.redSoft, color: ui.red },
};
const NOTICES = {
  warn:  { background: ui.orangeSoft, color: ui.ink },
  error: { background: ui.redSoft, color: ui.red },
  ok:    { background: ui.greenSoft, color: ui.ink },
  info:  { background: ui.fill, color: ui.ink },
};

export const kit = {
  h2: { fontWeight: 800, fontSize: 18, lineHeight: 1.3, color: ui.ink, margin: 0 },
  caption: { color: ui.muted, fontWeight: 500, fontSize: 13, lineHeight: 1.5 },
  label: { display: 'block', fontWeight: 700, fontSize: 14, color: ui.ink },
  input: {
    width: '100%', boxSizing: 'border-box', marginTop: 6, minHeight: 46, padding: '10px 12px', borderRadius: radius.md,
    border: border.strong, background: ui.white, color: ui.ink, fontWeight: 500, fontSize: 16, fontFamily: 'inherit',
  },
  card: { background: ui.white, border: border.line, borderRadius: radius.lg, padding: 16 },
  row: { padding: '12px 0', borderBottom: border.line },
  split: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  chip: (active) => (active
    ? { ...chipBase, background: ui.green, color: ui.white, fontWeight: 700 }
    : { ...chipBase, background: ui.fill, color: ui.ink, fontWeight: 500 }),
  tag: (kind = 'soft') => ({
    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: radius.sm,
    fontWeight: 700, fontSize: 12, lineHeight: 1.2, whiteSpace: 'nowrap', ...TAGS[kind],
  }),
  notice: (kind = 'warn') => ({
    padding: '12px 14px', borderRadius: radius.md, fontWeight: 500, fontSize: 14, lineHeight: 1.6, ...NOTICES[kind],
  }),
  iconBtn: {
    width: 44, height: 44, flexShrink: 0, padding: 0, borderRadius: radius.md, border: 'none', background: 'transparent', color: ui.ink,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  },
  check: { display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, fontWeight: 700, fontSize: 15, cursor: 'pointer' },
  checkbox: { width: 22, height: 22, flexShrink: 0, accentColor: ui.green, margin: 0 },
};

// ─── 商品顏色（9 種）：沒有照片時當底色 ─────────────────────
// 既有商品存的是舊色碼，照樣顯示；這裡只影響之後新增的商品
export const PRODUCT_COLOR_PRESETS = [
  '#E4572E', '#FF9F1C', '#E9C46A', '#7FB069', '#2A9D8F', '#4D8FAC', '#7A6FB0', '#D26A9A', '#8A7968',
];
