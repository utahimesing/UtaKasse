/**
 * 場次輔助（v1.2.0）
 *
 * 「電商銷售」是內建的固定場次：給手動登記的電商訂單用，永遠不能設成營業中、不能編輯或封存。
 * 姬帳同一時間只有一個營業中的場次，所以電商不能做成一般場次，否則切過去忘了切回來，現場的帳會記錯。
 */
import { t } from '../i18n/t.js';
import { withRegion } from './region.js';

export const ONLINE_EVENT_ID = 'evt-online';

export function makeOnlineEvent() {
  return withRegion({
    id: ONLINE_EVENT_ID,
    name: t('event.online'),
    kind: 'online',
    date: t('event.onlineDate'),
    status: 'inactive',
    archived: false,
    createdAt: 0,
  });
}

export function isOnlineEvent(evt) {
  return evt?.id === ONLINE_EVENT_ID;
}

/** 一般場次（不含電商銷售） */
export function boothEvents(events) {
  return (events ?? []).filter((e) => !isOnlineEvent(e));
}

/** 一般場次在前、電商銷售固定放最後 */
export function sortEventsForSelect(events) {
  const list = events ?? [];
  return [...boothEvents(list), ...list.filter(isOnlineEvent)];
}

/** 還原舊備份或升級時補上電商場次；已經有的話只確保它不會變成營業中 */
export function withOnlineEvent(events) {
  const list = events ?? [];
  if (!list.some(isOnlineEvent)) return [...list, makeOnlineEvent()];
  return list.map((e) => (isOnlineEvent(e) ? { ...e, kind: 'online', status: 'inactive', archived: false } : e));
}
