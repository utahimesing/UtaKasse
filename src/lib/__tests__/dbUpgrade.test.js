import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { it, expect } from 'vitest';

/** 模擬使用者手機上已經有 v1.1.7（DB v5）的資料，開啟新版後自動升級 */
it('DB v5 → v7：原本的資料一筆不少，加入電商場次，場次補上台幣與台北', async () => {
  const old = new Dexie('UtakasseDB');
  old.version(5).stores({
    events: 'id, name, status, date, createdAt',
    categories: 'id, sortOrder',
    products: 'id, archived, *categoryIds, isNew, stock, sortOrder',
    bonusRules: 'id, enabled, triggerType, exclusiveGroup, sortOrder',
    paymentMethods: 'id, enabled, isDefault, sortOrder',
    preOrders: 'id, eventId, status, phoneLast5, bankLast5',
    transactions: 'id, eventId, date, type, createdAt, preorderId',
  });
  const evt = { id: 'e1', name: 'CWT72_261227', date: '2026-12-27', status: 'active', createdAt: 5, cashFloats: { '2026-12-27': 3000 } };
  const product = { id: 'a', name: 'A', price: 100, stock: 7, archived: false, isNew: false };
  const po = { id: 'p1', eventId: 'e1', status: 'pending', buyerName: '小美', items: [{ productId: 'a', qty: 3 }] };
  const tx = { id: 't1', eventId: 'e1', date: '2026-12-27', type: 'sale', createdAt: 6, items: [], stockDeducted: { a: 1 } };
  await Promise.all([old.events.add(evt), old.products.add(product), old.preOrders.add(po), old.transactions.add(tx)]);
  old.close();

  const { default: db } = await import('../../db.js');
  await db.open();
  expect(db.verno).toBe(7);
  expect(await db.events.get('e1')).toEqual({ ...evt, currency: 'TWD', timeZone: 'Asia/Taipei' });
  expect(await db.events.get('evt-online')).toMatchObject({ name: '電商銷售', status: 'inactive' });
  expect(await db.products.toArray()).toEqual([product]);
  expect(await db.preOrders.toArray()).toEqual([po]);
  expect(await db.transactions.toArray()).toEqual([tx]);
});
