import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { validateBackupPayload } from '../../db.js';
import { safeImageSrc } from '../imageSource.js';

const base = { version: 5, exportedAt: '2026-12-27T00:00:00.000Z' };
const withPreorder = (row) => ({ ...base, preOrders: [{ id: 'po1', ...row }] });
const withTx = (row) => ({ ...base, transactions: [{ id: 'tx1', ...row }] });

describe('還原前檢查預購單與交易明細', () => {
  it('正常資料通過（含套組、折抵、特典）', () => {
    const items = [
      { productId: 'p1', productName: '海報', qty: 1, unitPrice: 200 },
      { productId: 'b1', productName: '套組', qty: 1, unitPrice: 500, kind: 'bundle', components: [{ productId: 'p1', productName: '海報', qty: 2 }] },
    ];
    expect(() => validateBackupPayload({
      ...withPreorder({ buyerName: '買家', phoneLast5: '00001', bankLast5: null, items, totalPrice: 700, depositPaid: 0, balanceDue: 700, note: '' }),
      transactions: [{
        id: 'tx1', receiptNo: 'ABCDE', createdAt: 1, subtotal: 700, items, note: null,
        payments: [{ methodId: null, methodName: '現金', amount: 700, isCash: true }],
        discounts: [{ ruleId: 'r', ruleName: '合購', times: 1, amount: -100 }],
        bonusesTriggered: [{ ruleId: 'r2', ruleName: '滿額禮', bonusText: '小卡' }],
      }],
    })).not.toThrow();
  });

  it('v1.2.0 的新資料通過：已取消的預購、含套組的預購、電商訂單', () => {
    const bundle = { productId: 'b1', productName: '套組', qty: 1, unitPrice: 500, kind: 'bundle', components: [{ productId: 'p1', productName: '海報', qty: 2 }] };
    expect(() => validateBackupPayload({
      ...base,
      version: 6,
      preOrders: [
        { id: 'a', buyerName: '買家', items: [bundle], status: 'cancelled', cancelledAt: 1766800000000 },
        { id: 'b', buyerName: '買家', items: [bundle], status: 'pending', cancelledAt: null },
      ],
      transactions: [
        { id: 't1', type: 'online_store', eventId: 'evt-online', platform: '蝦皮', externalOrderId: 'A1', items: [bundle] },
        { id: 't2', type: 'online_store', eventId: 'evt-online', platform: '賣貨便', externalOrderId: null, items: [] },
      ],
    })).not.toThrow();
  });

  it('舊備份：缺欄位、null、數字存成字串都放行', () => {
    expect(() => validateBackupPayload(withPreorder({}))).not.toThrow();
    expect(() => validateBackupPayload(withPreorder({ items: null, totalPrice: '100', phoneLast5: 12345 }))).not.toThrow();
    expect(() => validateBackupPayload(withTx({ items: [], payments: [], bonusesTriggered: null }))).not.toThrow();
  });

  it.each([
    ['預購 items 不是陣列', withPreorder({ items: 'oops' }), 'preOrders[0].items'],
    ['預購品項是 null', withPreorder({ items: [null] }), 'preOrders[0].items[0]'],
    ['買家名稱是物件', withPreorder({ buyerName: { a: 1 } }), 'preOrders[0].buyerName'],
    ['尾款不是數字', withPreorder({ balanceDue: 'abc' }), 'preOrders[0].balanceDue'],
    ['電商訂單編號是物件', withTx({ externalOrderId: {} }), 'transactions[0].externalOrderId'],
    ['交易 items 不是陣列', withTx({ items: 5 }), 'transactions[0].items'],
    ['交易數量不是數字', withTx({ items: [{ qty: 'x' }] }), 'transactions[0].items[0].qty'],
    ['付款方式不是陣列', withTx({ payments: {} }), 'transactions[0].payments'],
    ['套組內容物壞掉', withTx({ items: [{ kind: 'bundle', components: 'x' }] }), 'transactions[0].items[0].components'],
  ])('擋下：%s', (_, data, where) => {
    expect(() => validateBackupPayload(data)).toThrow(where);
  });
});

describe('商品圖片只收 App 內上傳的圖', () => {
  it('data:image 的 base64 圖片可以用', () => {
    expect(safeImageSrc('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
  });
  it.each([
    'https://evil.example/t.gif', '//evil.example/t.gif', 'javascript:alert(1)',
    'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', '', null, undefined, { a: 1 },
  ])('不收 %s', (v) => {
    expect(safeImageSrc(v)).toBeNull();
  });
});
