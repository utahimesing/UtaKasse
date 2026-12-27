/**
 * 交易的文字描述（報表頁、電商登記、Excel 共用）
 */
export function txDiscountTotal(tx) {
  return (Array.isArray(tx?.discounts) ? tx.discounts : []).reduce((s, d) => s + (Number(d.amount) || 0), 0);
}

/** 交易裡「套用活動」文字：`海報 Buy 2 for 400 ×1；滿800送小卡` */
export function describeTxActivities(tx) {
  const parts = [];
  for (const d of tx?.discounts ?? []) parts.push(`${d.ruleName ?? d.ruleId} ×${d.times ?? 1}`);
  for (const b of tx?.bonusesTriggered ?? []) parts.push(describeBonus(b));
  return parts.join('；');
}

export function describeBonus(b) {
  return b?.ruleName ?? b?.bonusText ?? b?.ruleId ?? '';
}

/** 套組內容：`海報A、海報C×2` */
export function describeBundleContents(item) {
  return (item?.components ?? []).map((c) => (c.qty > 1 ? `${c.productName}×${c.qty}` : c.productName)).join('、');
}

/** 品項摘要：`海報A×1、大套組[海報C]×1` */
export function describeTxItems(tx) {
  return (tx?.items ?? [])
    .map((it) => (it.kind === 'bundle' ? `${it.productName}[${describeBundleContents(it)}]×${it.qty}` : `${it.productName}×${it.qty}`))
    .join('、');
}
