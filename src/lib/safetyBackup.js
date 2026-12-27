/**
 * 還原點與 JSON 備份檔（v1.1.7）
 *
 * 還原備份會蓋掉目前所有資料，所以每次還原前先把現況存成「還原點」，選錯檔案也能救回來。
 * 還原點放在另一個資料庫（UtakasseSafety），不動主資料庫的結構；最多留 MAX_SNAPSHOTS 份，舊的自動刪除。
 * 還原點只在這台裝置上，不能取代 Google Drive 或 JSON 備份。
 */
import { t } from '../i18n/t.js';
import Dexie from 'dexie';
import { exportAllData, importAllData, validateBackupPayload } from '../db.js';
import { getDateKey, getTimeHMS } from './zonedTime.js';

export const MAX_SNAPSHOTS = 3;
export const SAFETY_FAILED = 'SAFETY_FAILED';

const safetyDb = new Dexie('UtakasseSafety');
safetyDb.version(1).stores({ snapshots: '++id, savedAt' });

/** 把目前資料存成一份還原點，並刪掉超過上限的舊還原點 */
export async function saveSafetySnapshot() {
  const data = await exportAllData();
  await safetyDb.transaction('rw', safetyDb.snapshots, async () => {
    await safetyDb.snapshots.add({
      savedAt: Date.now(),
      counts: {
        transactions: data.transactions.length,
        preOrders: data.preOrders.length,
        products: data.products.length,
      },
      data,
    });
    const ids = await safetyDb.snapshots.orderBy('id').primaryKeys();
    await safetyDb.snapshots.bulkDelete(ids.slice(0, Math.max(0, ids.length - MAX_SNAPSHOTS)));
  });
}

/** 還原點清單（新的在前），不含資料內容 */
export async function listSafetySnapshots() {
  const rows = await safetyDb.snapshots.orderBy('id').reverse().toArray();
  return rows.map(({ id, savedAt, counts }) => ({ id, savedAt, counts }));
}

export async function clearSafetySnapshots() {
  await safetyDb.snapshots.clear();
}

async function saveOrThrow() {
  try {
    await saveSafetySnapshot();
  } catch (e) {
    const err = new Error(t('backup.snapshotFailed'), { cause: e });
    err.code = SAFETY_FAILED;
    throw err;
  }
}

/**
 * 還原備份：先檢查格式 → 存還原點 → 才覆蓋。
 * 還原點存不進去時丟出 code = SAFETY_FAILED，資料不會動；使用者同意後可用 skipSafety 再試。
 */
export async function restoreWithSafety(rawData, { skipSafety = false } = {}) {
  validateBackupPayload(rawData);
  if (!skipSafety) await saveOrThrow();
  await importAllData(rawData);
}

/** 回到某個還原點。目前的資料也會先存成新的還原點，所以可以再反悔 */
export async function restoreSafetySnapshot(id) {
  const snap = await safetyDb.snapshots.get(id); // 先讀出來，下面清舊的時候可能會刪到它
  if (!snap) throw new Error(t('backup.noSnapshot'));
  await saveOrThrow();
  await importAllData(snap.data, { trusted: true });
}

/** 檔名：utakasse_backup_2026-12-25_020315.json（台北時間） */
export function backupFileName(d = new Date()) {
  return `utakasse_backup_${getDateKey(d)}_${getTimeHMS(d).replaceAll(':', '')}.json`;
}

/** 檢查這份備份之後還原不還原得回來；可以就回傳 null，不行就回傳原因 */
export function findBackupProblem(data) {
  try {
    validateBackupPayload(JSON.parse(JSON.stringify(data)));
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
