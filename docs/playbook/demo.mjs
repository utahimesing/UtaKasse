// 示範資料：名字、商品、價格都是虛構的，商品圖沿用教學影片那一套
import { art } from '../tutorial/video/製作檔/data.mjs';
const svg = (s) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;
export const pictures = Object.fromEntries(Object.entries(art).map(([k, s]) => [k, svg(s)]));
export function demo(img, today) {
  const now = Date.now(), y = today.replace(/-/g, '').slice(2);
  const p = (id, name, price, stock, cat, o, more = {}) => ({ id, name, price, stock, categoryIds: [cat], color: '#7FB069', imageUrl: img[id] ?? null, isNew: false, archived: false, type: 'single', sortOrder: o, ...more });
  const it = (id, name, qty, unitPrice) => ({ productId: id, productName: name, qty, unitPrice });
  const po = (id, buyerName, phoneLast5, items, depositPaid) => {
    const totalPrice = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    return { id, eventId: 'e1', buyerName, phoneLast5, bankLast5: null, orderId: null, items, totalPrice, depositPaid, balanceDue: totalPrice - depositPaid, status: 'pending', collectedAt: null, transactionId: null, note: '' };
  };
  const slot = (id, label, qty, ids, key = 'qty') => ({ id, label, [key]: qty, poolProductIds: ids });
  const rule = (id, name, o, more) => ({ id, name, enabled: true, exclusiveGroup: null, sortOrder: o, ...more });
  return {
    version: 5, exportedAt: new Date().toISOString(),
    events: [{ id: 'e1', name: `姬帳示範場_${y}`, date: today, status: 'active', archived: false, createdAt: now }],
    categories: [['c1', '海報'], ['c2', '書'], ['c3', '周邊']].map(([id, name], i) => ({ id, name, color: '#FFBF69', sortOrder: i + 1, createdAt: now })),
    products: [
      p('star', '星空海報', 250, 20, 'c1', 0), p('moon', '月光海報', 250, 20, 'c1', 1), p('book', '寫真書', 400, 10, 'c2', 2, { isNew: true }),
      p('std', '壓克力立牌', 350, 5, 'c3', 3), p('stk', '貼紙包', 100, null, 'c3', 4),
      p('set', '應援套組', 700, null, 'c3', 5, { type: 'bundle', color: '#E9C46A', bundleSlots: [slot('b1', '寫真書', 1, ['book'], 'pickQty'), slot('b2', '任選海報', 1, ['star', 'moon'], 'pickQty'), slot('b3', '貼紙包', 1, ['stk'], 'pickQty')] }),
    ],
    bonusRules: [
      rule('r1', '海報任選 2 張 400', 1, { triggerType: 'combo', rewardType: 'price', comboPrice: 400, slots: [slot('s1', '任選海報', 2, ['star', 'moon'])], bonusText: '' }),
      rule('r2', '滿 600 送明信片', 2, { triggerType: 'amount', categoryId: null, triggerAmount: 600, bonusText: '明信片 1 張', exclusiveGroup: '滿額禮' }),
      rule('r3', '滿 1000 送簽名小卡', 3, { triggerType: 'amount', categoryId: null, triggerAmount: 1000, bonusText: '簽名小卡 1 張', exclusiveGroup: '滿額禮' }),
      rule('r4', '應援套組', 4, { triggerType: 'bundle', productId: 'set' }),
    ],
    paymentMethods: [{ id: 'pm1', name: '現金', isCash: true, enabled: true, isDefault: true, sortOrder: 1 }, { id: 'pm2', name: 'LINE Pay', isCash: false, enabled: true, isDefault: false, sortOrder: 2 }, { id: 'pm3', name: '轉帳', isCash: false, enabled: false, isDefault: false, sortOrder: 3 }],
    preOrders: [po('o1', '小美', '12345', [it('std', '壓克力立牌', 1, 350)], 350), po('o2', '阿哲', '24680', [it('star', '星空海報', 2, 250)], 200), po('o3', '小葵', '13579', [it('std', '壓克力立牌', 2, 350)], 700)],
    transactions: [],
  };
}
