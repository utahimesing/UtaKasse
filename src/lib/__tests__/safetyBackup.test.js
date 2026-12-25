import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import Dexie from 'dexie';
import db, { exportAllData } from '../../db.js';
import {
  MAX_SNAPSHOTS, SAFETY_FAILED, backupFileName, clearSafetySnapshots, findBackupProblem,
  listSafetySnapshots, restoreSafetySnapshot, restoreWithSafety,
} from '../safetyBackup.js';

const product = (name) => ({ id: 'p1', name, price: 1, stock: 1, archived: false, isNew: false, categoryIds: [], type: 'single' });
const backup = (name) => ({ version: 5, exportedAt: '2026-12-25T00:00:00.000Z', products: [product(name)] });
const currentName = async () => (await db.products.get('p1'))?.name;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await clearSafetySnapshots();
  await db.products.add(product('原本'));
});
afterEach(() => vi.restoreAllMocks());

describe('還原前自動保留', () => {
  it('匯出 → 還原，內容完全一致', async () => {
    const before = await exportAllData();
    await db.products.clear();
    await restoreWithSafety(JSON.parse(JSON.stringify(before)));
    expect((await exportAllData()).products).toEqual(before.products);
  });

  it('還原錯檔案可以救回來，也可以再反悔', async () => {
    await restoreWithSafety(backup('錯的檔案'));
    expect(await currentName()).toBe('錯的檔案');
    const [snap] = await listSafetySnapshots();
    expect(snap.counts.products).toBe(1);
    await restoreSafetySnapshot(snap.id);
    expect(await currentName()).toBe('原本');
    await restoreSafetySnapshot((await listSafetySnapshots())[0].id);
    expect(await currentName()).toBe('錯的檔案');
  });

  it('格式錯誤：資料不動，也不佔用還原點', async () => {
    await expect(restoreWithSafety({ version: 99 })).rejects.toThrow('備份');
    expect(await currentName()).toBe('原本');
    expect(await listSafetySnapshots()).toHaveLength(0);
  });

  it(`最多留 ${MAX_SNAPSHOTS} 份；滿的時候仍可回到最舊的一份`, async () => {
    for (const n of ['1', '2', '3', '4']) await restoreWithSafety(backup(n));
    const list = await listSafetySnapshots();
    expect(list).toHaveLength(MAX_SNAPSHOTS);
    await restoreSafetySnapshot(list.at(-1).id);
    expect(await currentName()).toBe('1');
    expect(await listSafetySnapshots()).toHaveLength(MAX_SNAPSHOTS);
  });

  it('還原點存不進去：先停下來不覆蓋，使用者同意後才繼續', async () => {
    vi.spyOn(Dexie.prototype, 'transaction').mockImplementationOnce(() => Promise.reject(new Error('QuotaExceeded')));
    await expect(restoreWithSafety(backup('新'))).rejects.toMatchObject({ code: SAFETY_FAILED });
    expect(await currentName()).toBe('原本');
    await restoreWithSafety(backup('新'), { skipSafety: true });
    expect(await currentName()).toBe('新');
  });
});

describe('匯出備份檔', () => {
  it('檔名用台北時間', () => {
    expect(backupFileName(new Date('2026-12-24T18:03:15Z'))).toBe('utakasse_backup_2026-12-25_020315.json');
  });
  it('之後還原不了的備份會先提醒', async () => {
    expect(findBackupProblem(await exportAllData())).toBe(null);
    await db.products.update('p1', { name: 'x'.repeat(121) });
    expect(findBackupProblem(await exportAllData())).toContain('長度超過限制');
  });
});
