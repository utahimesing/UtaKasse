import db from '../db.js';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_RECEIPT_TRIES = 1000;

function makeReceiptNo() {
  let out = '';
  for (let i = 0; i < 5; i++) out += CHARS[Math.floor(Math.random() * CHARS.length)];
  return out;
}

/** 5 碼交易編號，現場銷售與電商登記共用 */
export async function generateUniqueReceiptNo() {
  const txs = await db.transactions.toArray();
  const used = new Set(txs.map((tx) => String(tx.receiptNo ?? '').trim()).filter(Boolean));
  let receiptNo = makeReceiptNo();
  // 有上限的迴圈：5 碼 32 進位有 3,300 萬種組合，實務上第一次就會成功
  for (let i = 0; i < MAX_RECEIPT_TRIES && used.has(receiptNo); i++) receiptNo = makeReceiptNo();
  if (used.has(receiptNo)) receiptNo = `${receiptNo}${Date.now().toString(36).slice(-3).toUpperCase()}`;
  return receiptNo;
}
