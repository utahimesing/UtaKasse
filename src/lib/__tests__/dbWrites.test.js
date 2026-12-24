import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import db, { commitSaleTx, commitPreorderPickup, voidTransaction, exportAllData, validateBackupPayload } from '../../db.js';

const product = (id, stock, extra = {}) => ({
  id, name: `商品${id}`, price: 100, stock, archived: false, isNew: false, categoryIds: [], ...extra,
});
const item = (productId, qty, extra = {}) => ({ productId, productName: `商品${productId}`, qty, unitPrice: 100, ...extra });
const sale = (id, items) => ({ id, eventId: 'e1', date: '2026-12-25', createdAt: 1, type: 'sale', items, subtotal: 100, payments: [] });
const pickup = (id, items, preorderId = 'po1') => ({ ...sale(id, items), type: 'preorder_pickup', preorderId });
const stockOf = async (id) => (await db.products.get(id)).stock;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.products.bulkAdd([product('a', 10), product('b', 1), product('free', null), product('set', 5, { type: 'bundle', bundleSlots: [] })]);
  await db.preOrders.add({ id: 'po1', eventId: 'e1', status: 'pending', items: [item('a', 2)] });
});

describe('現場銷售寫入', () => {
  it('扣庫存（套組含內容物）並記下實際扣掉的數量；不限庫存不扣', async () => {
    await commitSaleTx(sale('t1', [
      item('a', 1), item('free', 3),
      item('set', 2, { kind: 'bundle', components: [{ productId: 'a', qty: 2 }] }),
    ]));
    expect(await stockOf('a')).toBe(5);
    expect(await stockOf('set')).toBe(3);
    expect(await stockOf('free')).toBe(null);
    expect((await db.transactions.get('t1')).stockDeducted).toEqual({ a: 5, set: 2 });
  });

  it('寫交易失敗時，庫存整筆回滾', async () => {
    await db.transactions.add(sale('dup', []));
    await expect(commitSaleTx(sale('dup', [item('a', 3)]))).rejects.toThrow();
    expect(await stockOf('a')).toBe(10);
  });
});

describe('預購取件不會重複', () => {
  it('同時按兩次：只成功一次，庫存只扣一次', async () => {
    const r = await Promise.allSettled([
      commitPreorderPickup(pickup('t1', [item('a', 2)])),
      commitPreorderPickup(pickup('t2', [item('a', 2)])),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await db.transactions.count()).toBe(1);
    expect(await stockOf('a')).toBe(8);
  });

  it('已取件的單再取一次會被擋下，連加購也不會寫入', async () => {
    await commitPreorderPickup(pickup('t1', [item('a', 2)]));
    await expect(commitPreorderPickup(pickup('t2', [item('a', 2)]), sale('t3', [item('b', 1)]))).rejects.toThrow('已經取件');
    expect(await db.transactions.count()).toBe(1);
    expect(await stockOf('b')).toBe(1);
  });

  it('同批加購另記一筆，各自記錄扣掉的庫存', async () => {
    await commitPreorderPickup(pickup('t1', [item('a', 2)]), sale('t2', [item('a', 1), item('b', 1)]));
    expect(await stockOf('a')).toBe(7);
    expect((await db.transactions.get('t1')).stockDeducted).toEqual({ a: 2 });
    expect((await db.transactions.get('t2')).stockDeducted).toEqual({ a: 1, b: 1 });
    expect(await db.preOrders.get('po1')).toMatchObject({ status: 'collected', transactionId: 't1' });
  });

  it('作廢後改回未取件，可以重新取件', async () => {
    await commitPreorderPickup(pickup('t1', [item('a', 2)]));
    expect(await voidTransaction('t1')).toEqual({ preorderReset: true });
    expect(await stockOf('a')).toBe(10);
    await commitPreorderPickup(pickup('t2', [item('a', 2)]));
    expect(await stockOf('a')).toBe(8);
  });
});

describe('作廢加回庫存', () => {
  it('庫存不足時只加回實際扣掉的數量', async () => {
    await commitPreorderPickup(pickup('t1', [item('b', 3)]));
    expect(await stockOf('b')).toBe(0);
    await voidTransaction('t1');
    expect(await stockOf('b')).toBe(1);
  });

  it('v1.1.6 以前的交易沒有記錄，沿用品項數量', async () => {
    await db.transactions.add(sale('old', [item('a', 2)]));
    await voidTransaction('old');
    expect(await stockOf('a')).toBe(12);
  });

  it('不能重複作廢', async () => {
    await commitSaleTx(sale('t1', [item('a', 1)]));
    await voidTransaction('t1');
    await expect(voidTransaction('t1')).rejects.toThrow('已經作廢過');
    expect(await stockOf('a')).toBe(10);
  });
});

describe('備份格式', () => {
  it('含 stockDeducted 的資料可以通過驗證；負數會被擋', async () => {
    await commitSaleTx(sale('t1', [item('a', 1)]));
    const data = await exportAllData();
    expect(() => validateBackupPayload(data)).not.toThrow();
    data.transactions[0].stockDeducted = { a: -1 };
    expect(() => validateBackupPayload(data)).toThrow('stockDeducted');
  });
});
