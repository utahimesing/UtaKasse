/**
 * 日期與時間一律用「場次的時區」算，跟手機本身的時區無關。
 * 沒有指定時區時用台北（備份檔名、第一次使用的範例資料）。
 */
export const DEFAULT_TIME_ZONE = 'Asia/Taipei';

function partsOf(d, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hourCycle: 'h23', // 部分瀏覽器 hour12:false 會把午夜寫成 24:00
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** YYYY-MM-DD */
export function getDateKey(d = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const p = partsOf(d, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** HH:MM:SS（24 小時制） */
export function getTimeHMS(d = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const p = partsOf(d, timeZone);
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** 距離那個時區的下一個午夜還有多久（多留 1 秒）。日光節約時間換日那天會差 1 小時，醒來後會再算一次 */
export function getNextMidnightMs(now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const p = partsOf(now, timeZone);
  const passedMs = ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000;
  return Math.max(1000, 24 * 60 * 60 * 1000 - passedMs + 1000);
}
