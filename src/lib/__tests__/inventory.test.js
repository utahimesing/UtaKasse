import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import db, {
  cancelPreorder, commitPreorderPickup, commitSaleTx, exportAllData, importAllData, importPreorders,
  restorePreorder, savePreorder, validateBackupPayload, voidTransaction,
} from '../../db.js';
import { ensureSeedData } from '../seed.js';
import { ONLINE_EVENT_ID, makeOnlineEvent } from '../events.js';
import { STOCK_SHORT, availableOf, buildReservations, describeBuyers, listOverbooked } from '../inventory.js';
import { addProductLine, itemsFromLines, linesFromItems, linesTotal, setQty } from '../orderDraft.js';
import { parsePreordersCsvText } from '../csv.js';
import { calcTodayRevenueSummaryForEventDate } from '../reporting.js';
import { buildSummaryModel } from '../reportModel.js';

const product = (id, stock, extra = {}) => ({ id, name: `商品${id}`, price: 100, stock, archived: false, isNew: false, categoryIds: [], ...extra });
const item = (productId, qty, extra = {}) => ({ productId, productName: `商品${productId}`, qty, unitPrice: 100, ...extra });
const event = (id, extra = {}) => ({ id, name: id, date: '2026-12-27', status: 'inactive', archived: false, createdAt: 1, ...extra });
const order = (id, items, extra = {}) => ({
  id, eventId: 'e1', buyerName: `買家${id}`, phoneLast5: '12345', orderId: null, items,
  totalPrice: 100, depositPaid: 0, balanceDue: 100, status: 'pending', collectedAt: null, transactionId: null, ...extra,
});
const sale = (id, items, extra = {}) => ({ id, receiptNo: id, eventId: 'e1', date: '2026-12-27', createdAt: 1, type: 'sale', items, subtotal: 100, payments: [], ...extra });
const pickup = (id, preorderId, items) => sale(id, items, { type: 'preorder_pickup', preorderId });
const online = (id, items, extra = {}) => sale(id, items, { type: 'online_store', eventId: ONLINE_EVENT_ID, platform: '賣貨便', externalOrderId: null, ...extra });

const stockOf = async (id) => (await db.products.get(id)).stock;
const available = async (id) => availableOf(
  await db.products.get(id),
  buildReservations(await db.preOrders.toArray(), await db.events.toArray()),
);

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.events.bulkAdd([event('e1', { status: 'active' }), event('e2'), makeOnlineEvent()]);
  await db.products.bulkAdd([product('a', 5), product('b', 2), product('free', null), product('set', 5, { type: 'bundle', bundleSlots: [] })]);
});

describe('可賣量＝在庫−預購保留', () => {
  it('庫存 5、預購 3：現場只能再賣 2 個，超過整筆不寫', async () => {
    await savePreorder(order('p1', [item('a', 3)]));
    expect(await available('a')).toBe(2);
    await expect(commitSaleTx(sale('t1', [item('a', 3)]))).rejects.toMatchObject({ code: STOCK_SHORT });
    expect(await db.transactions.count()).toBe(0);
    expect(await stockOf('a')).toBe(5);
    await commitSaleTx(sale('t2', [item('a', 2)]));
    expect(await available('a')).toBe(0);
    // 預購的 3 個還在，取件扣得到
    await commitPreorderPickup(pickup('t3', 'p1', [item('a', 3)]));
    expect((await db.transactions.get('t3')).stockDeducted).toEqual({ a: 3 });
    expect(await stockOf('a')).toBe(0);
    expect(await available('a')).toBe(0);
  });

  it('其他場次的預購也算；封存、已取件、已取消的不算；不限庫存不受影響', async () => {
    await db.preOrders.bulkAdd([
      order('p1', [item('a', 1), item('free', 9)]),
      order('p2', [item('a', 1)], { eventId: 'e2' }),
      order('p3', [item('a', 1)], { status: 'collected' }),
      order('p4', [item('a', 1)], { status: 'cancelled' }),
    ]);
    expect(await available('a')).toBe(3);
    expect(await available('free')).toBe(null);
    await db.events.update('e2', { archived: true });
    expect(await available('a')).toBe(4);
  });

  it('提醒會標出不是營業中場次的單', async () => {
    await db.preOrders.add(order('p2', [item('a', 1)], { eventId: 'e2' }));
    const r = buildReservations(await db.preOrders.toArray(), await db.events.toArray());
    expect(describeBuyers('a', r)).toBe('買家p2（e2）');
  });

  it('套組的預購會保留內容物，取件時內容物也會扣', async () => {
    const items = [item('set', 1, { kind: 'bundle', components: [{ productId: 'a', productName: '商品a', qty: 2 }] })];
    await savePreorder(order('p1', items));
    expect([await available('set'), await available('a')]).toEqual([4, 3]);
    await commitPreorderPickup(pickup('t1', 'p1', items));
    expect([await stockOf('set'), await stockOf('a')]).toEqual([4, 3]);
  });

  it('取件加購不能吃到別人的預購，失敗時取件也一起回滾', async () => {
    await savePreorder(order('p1', [item('a', 1)]));
    await savePreorder(order('p2', [item('a', 3)]));
    await expect(commitPreorderPickup(pickup('t1', 'p1', [item('a', 1)]), sale('t2', [item('a', 2)]))).rejects.toMatchObject({ code: STOCK_SHORT });
    expect((await db.preOrders.get('p1')).status).toBe('pending');
    expect(await stockOf('a')).toBe(5);
    await commitPreorderPickup(pickup('t1', 'p1', [item('a', 1)]), sale('t2', [item('a', 1)]));
    expect(await stockOf('a')).toBe(3);
    expect(await available('a')).toBe(0);
  });

  it('作廢取件：庫存加回，也重新保留', async () => {
    await savePreorder(order('p1', [item('a', 3)]));
    await commitPreorderPickup(pickup('t1', 'p1', [item('a', 3)]));
    expect(await available('a')).toBe(2);
    await voidTransaction('t1');
    expect([await stockOf('a'), await available('a')]).toEqual([5, 2]);
  });
});

describe('預購單手動管理', () => {
  it('修改時不會跟自己搶庫存', async () => {
    await savePreorder(order('p1', [item('a', 4)]));
    await savePreorder(order('p1', [item('a', 5)]));
    expect(await available('a')).toBe(0);
    await expect(savePreorder(order('p2', [item('a', 1)]))).rejects.toMatchObject({ code: STOCK_SHORT });
    await savePreorder(order('p2', [item('a', 1)]), { allowOver: true });
    expect(await available('a')).toBe(-1);
    const reservations = buildReservations(await db.preOrders.toArray(), await db.events.toArray());
    expect(listOverbooked(await db.products.toArray(), reservations)).toEqual([{ productId: 'a', name: '商品a', short: 1 }]);
    expect(describeBuyers('a', reservations, 1)).toBe('買家p1 等 2 人');
  });

  it('取消釋出庫存、可以改回來；取消的單不能取件', async () => {
    await savePreorder(order('p1', [item('a', 3)]));
    await cancelPreorder('p1');
    expect(await available('a')).toBe(5);
    await expect(commitPreorderPickup(pickup('t1', 'p1', [item('a', 3)]))).rejects.toThrow('已經取消');
    await expect(savePreorder(order('p1', [item('a', 1)]))).rejects.toThrow('未取件');
    await restorePreorder('p1');
    expect(await available('a')).toBe(2);
  });

  it('已取件的不能取消或修改；訂單編號不能重複', async () => {
    await savePreorder(order('p1', [item('a', 1)], { orderId: 'A001' }));
    await expect(savePreorder(order('p2', [item('a', 1)], { orderId: ' a001 ' }))).rejects.toThrow('已經有了');
    await commitPreorderPickup(pickup('t1', 'p1', [item('a', 1)]));
    await expect(cancelPreorder('p1')).rejects.toThrow('未取件');
    await expect(savePreorder(order('p1', [item('a', 2)]))).rejects.toThrow('未取件');
  });
});

describe('預購 CSV 重複匯入', () => {
  const header = 'order_id,buyer_name,phone_last5,item_name,item_qty,unit_price,paid_amount';
  const parse = async (rows) => parsePreordersCsvText([header, ...rows].join('\n'), {
    productByName: new Map((await db.products.toArray()).map((p) => [p.name, p])),
    eventId: 'e1', expectedEventId: 'e1', expectedEventName: 'e1',
  }).preOrders;

  it('同一份匯入兩次不會變兩倍；新的單照樣加入', async () => {
    const rows = ['A1,小美,11111,商品a,1,100,100', ',阿明,22222,商品a,1,100,0'];
    expect((await importPreorders('e1', await parse(rows))).fresh).toHaveLength(2);
    const again = await importPreorders('e1', await parse([...rows, 'A3,小華,33333,商品b,1,100,0']));
    expect([again.fresh.length, again.same.length, again.changed.length]).toEqual([1, 2, 0]);
    expect(await db.preOrders.count()).toBe(3);
  });

  it('內容不同的單不會被蓋掉，已取消的也不會復活', async () => {
    await importPreorders('e1', await parse(['A1,小美,11111,商品a,1,100,100', 'A2,阿明,22222,商品a,1,100,0']));
    const p2 = (await db.preOrders.toArray()).find((p) => p.orderId === 'A2');
    await cancelPreorder(p2.id);
    const r = await importPreorders('e1', await parse(['A1,小美,11111,商品a,2,100,200', 'A2,阿明,22222,商品a,1,100,0']));
    expect([r.fresh.length, r.same.length, r.changed.length]).toEqual([0, 1, 1]);
    expect(r.changed[0].buyerName).toBe('小美');
    expect(await available('a')).toBe(4);
  });
});

describe('電商登記', () => {
  it('登記就扣庫存，作廢加回；同平台同編號不能登記兩次', async () => {
    await commitSaleTx(online('o1', [item('a', 2)], { externalOrderId: 'X1' }));
    expect(await available('a')).toBe(3);
    await expect(commitSaleTx(online('o2', [item('a', 1)], { externalOrderId: 'X1' }))).rejects.toThrow('已經登記過');
    await commitSaleTx(online('o3', [item('a', 1)], { externalOrderId: 'X1', platform: '蝦皮' }));
    await voidTransaction('o1');
    expect(await available('a')).toBe(4);
    await commitSaleTx(online('o4', [item('a', 1)], { externalOrderId: 'X1' })); // 作廢後可以重登
  });

  it('平台已經賣掉的超賣單，確認後仍可登記，並看得出預購不夠', async () => {
    await savePreorder(order('p1', [item('b', 2)]));
    await expect(commitSaleTx(online('o1', [item('b', 1)]))).rejects.toMatchObject({ code: STOCK_SHORT });
    await commitSaleTx(online('o1', [item('b', 1)]), { allowOver: true });
    expect([await stockOf('b'), await available('b')]).toEqual([1, -1]);
  });

  it('不混進現場實收；有平台折扣時報表帳目對得起來', async () => {
    const tx = online('o1', [item('a', 2)], { grossAmount: 200, subtotal: 180, discounts: [{ ruleId: 'online-discount', ruleName: '平台折扣', times: 1, amount: 20 }] });
    await commitSaleTx(tx);
    const transactions = await db.transactions.toArray();
    expect(calcTodayRevenueSummaryForEventDate({ dateKey: '2026-12-27', transactions })).toMatchObject({ todayRealTotal: 0, onlineStoreTotal: 180, onlineStoreCount: 1, allTotal: 180 });
    const { totals } = buildSummaryModel({ dateKey: '2026-12-27', transactions, products: await db.products.toArray(), categories: [] });
    expect(totals.goodsTotal - totals.discountTotal).toBe(totals.allTotal);
  });
});

describe('電商銷售場次與備份', () => {
  it('v5 備份還原後會補上電商場次；不會是營業中', async () => {
    await importAllData({ version: 5, exportedAt: '2026-12-25T00:00:00.000Z', events: [event('old', { status: 'active' })] });
    expect((await db.events.toArray()).map((e) => [e.id, e.status])).toEqual([[ONLINE_EVENT_ID, 'inactive'], ['old', 'active']]);
  });

  it('v6 匯出 → 還原，取消的單與電商交易都在', async () => {
    await savePreorder(order('p1', [item('a', 1)]));
    await cancelPreorder('p1');
    await commitSaleTx(online('o1', [item('a', 1)], { externalOrderId: 'X1' }));
    const data = JSON.parse(JSON.stringify(await exportAllData()));
    expect(data.version).toBe(6);
    expect(() => validateBackupPayload(data)).not.toThrow();
    await importAllData(data);
    const after = await exportAllData();
    expect(after.preOrders).toEqual(data.preOrders);
    expect(after.transactions).toEqual(data.transactions);
    expect(after.events).toEqual(data.events);
  });

  it('清空後重新建立：有範例場次，也有電商場次', async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await ensureSeedData();
    await ensureSeedData();
    expect((await db.events.toArray()).map((e) => e.id).sort()).toEqual(['evt-01', ONLINE_EVENT_ID].sort());
  });
});

describe('訂單表單的品項', () => {
  it('同商品合併、套組選款不同分開、數量 0 移除', () => {
    const a = product('a', 5);
    const set = product('set', 5);
    let lines = addProductLine(addProductLine([], a), a);
    lines = addProductLine(lines, set, [{ productId: 'a', productName: '商品a', qty: 1 }]);
    lines = addProductLine(lines, set, [{ productId: 'b', productName: '商品b', qty: 1 }]);
    expect(lines.map((l) => l.qty)).toEqual([2, 1, 1]);
    expect(linesTotal(lines)).toBe(400);
    expect(setQty(lines, lines[0].key, 0)).toHaveLength(2);
    expect(itemsFromLines(linesFromItems(itemsFromLines(lines)))).toEqual(itemsFromLines(lines));
  });
});
