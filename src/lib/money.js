/** 數字加千分位。只用在畫面上，計算和存檔一律用整數；要帶幣別符號請用 useRegion().price */
export function money(n) {
  return (Math.round(Number(n)) || 0).toLocaleString('en-US');
}
