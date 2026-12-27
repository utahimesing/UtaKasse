import { t } from '../i18n/t.js';
import { withRegion } from './region.js';
import db from '../db.js';
import { getDateKey } from './zonedTime.js';
import { PRODUCT_COLOR_PRESETS } from './uiPalette.js';
import { ONLINE_EVENT_ID, boothEvents, makeOnlineEvent } from './events.js';

export async function ensureSeedData() {
  // 包在同一個 rw transaction：React StrictMode（開發模式）會讓 effect 跑兩次，
  // 兩次同時進來時第二次會排在第一次之後，看到 count > 0 就直接結束，不會再 bulkAdd 撞 key。
  await db.transaction('rw', [db.categories, db.paymentMethods, db.products, db.bonusRules, db.events], async () => {
    const catCount = await db.categories.count();
    if (catCount === 0) await seedDefaults();
    // 固定的「電商銷售」場次：不管新裝或清空資料後都要在
    if (!(await db.events.get(ONLINE_EVENT_ID))) await db.events.add(makeOnlineEvent());
  });
}

async function seedDefaults() {
  const todayKey = getDateKey(new Date());

  const defaultCategories = [
    { id: 'cat-01', name: t('seed.categoryA'), color: PRODUCT_COLOR_PRESETS[0], sortOrder: 1, createdAt: Date.now() },
    { id: 'cat-02', name: t('seed.categoryB'), color: PRODUCT_COLOR_PRESETS[1], sortOrder: 2, createdAt: Date.now() },
  ];
  await db.categories.bulkAdd(defaultCategories);

  const defaultPaymentMethods = [
    { id: 'pm-01', name: t('seed.cash'), isCash: true, enabled: true, isDefault: true, sortOrder: 1 },
    { id: 'pm-02', name: 'LINE Pay', isCash: false, enabled: true, isDefault: false, sortOrder: 2 },
    { id: 'pm-03', name: t('seed.transfer'), isCash: false, enabled: false, isDefault: false, sortOrder: 3 },
  ];
  await db.paymentMethods.bulkAdd(defaultPaymentMethods);

  const defaultProducts = [
    { id: 'p-01', name: t('seed.productA'), price: 100, stock: 10, color: PRODUCT_COLOR_PRESETS[0], categoryIds: ['cat-01'], imageUrl: null, isNew: false, archived: false, type: 'single' },
    { id: 'p-02', name: t('seed.productB'), price: 200, stock: 10, color: PRODUCT_COLOR_PRESETS[1], categoryIds: ['cat-01'], imageUrl: null, isNew: false, archived: false, type: 'single' },
    { id: 'p-03', name: t('seed.productC'), price: 300, stock: 5,  color: PRODUCT_COLOR_PRESETS[2], categoryIds: ['cat-01'], imageUrl: null, isNew: false, archived: false, type: 'single' },
    { id: 'p-04', name: t('seed.productD'), price: 500, stock: null, color: PRODUCT_COLOR_PRESETS[0], categoryIds: ['cat-02'], imageUrl: null, isNew: true, archived: false, type: 'single' },
    { id: 'p-05', name: t('seed.productE'), price: 100, stock: 20, color: PRODUCT_COLOR_PRESETS[1], categoryIds: ['cat-02'], imageUrl: null, isNew: true, archived: false, type: 'single' },
    { id: 'p-06', name: t('seed.productF'), price: 150, stock: 20, color: PRODUCT_COLOR_PRESETS[2], categoryIds: ['cat-02'], imageUrl: null, isNew: false, archived: false, type: 'single' },
  ];
  await db.products.bulkAdd(defaultProducts);

  const bonusRules = [
    {
      id: 'br1',
      name: t('seed.comboName'),
      enabled: true,
      triggerType: 'combo',
      rewardType: 'gift',
      exclusiveGroup: null,
      sortOrder: 1,
      slots: [{ id: 'slot-br1-1', label: t('slot.legacyLabel'), qty: 1, poolProductIds: ['p-04'] }],
      bonusText: t('seed.comboText'),
    },
    {
      id: 'br2',
      name: t('seed.smallName'),
      enabled: true,
      triggerType: 'amount',
      exclusiveGroup: t('seed.group'),
      sortOrder: 2,
      categoryId: 'cat-02',
      triggerAmount: 300,
      bonusText: t('seed.smallText'),
    },
    {
      id: 'br3',
      name: t('seed.bigName'),
      enabled: true,
      triggerType: 'amount',
      exclusiveGroup: t('seed.group'),
      sortOrder: 3,
      categoryId: 'cat-02',
      triggerAmount: 600,
      bonusText: t('seed.bigText'),
    },
  ];
  await db.bonusRules.bulkAdd(bonusRules);

  const hasEvent = boothEvents(await db.events.toArray()).length > 0;
  if (!hasEvent) {
    await db.events.add(withRegion({
      id: 'evt-01',
      name: t('seed.event'),
      date: todayKey,
      status: 'active',
      createdAt: Date.now(),
    }));
  }
}
