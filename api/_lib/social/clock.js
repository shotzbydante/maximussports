/**
 * Clock arithmetic for the daily posts: "10:00 AM in Los Angeles" as an
 * instant, whatever the daylight-saving rules that week. Pure.
 */
export function zonedParts(at, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const get = (t) => Number(f.formatToParts(at).find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') };
}

/** The instant a wall-clock time happens in a time zone. */
export function zonedTime(y, m, d, h, min, timeZone) {
  const wanted = Date.UTC(y, m - 1, d, h, min);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    guess += wanted - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return new Date(guess);
}

const two = (n) => String(n).padStart(2, '0');

/** "2026-12-08" for the date in the time zone, shifted by `days`. */
export function localDate(at, timeZone, days = 0) {
  const p = zonedParts(at, timeZone);
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
}

/** Today's hour:minute in the time zone, as an instant. */
export function todayAt(now, hour, minute, timeZone) {
  const p = zonedParts(now, timeZone);
  return zonedTime(p.y, p.m, p.d, hour, minute, timeZone);
}

/** "2026-12-08T09:00" typed in a form, read in the time zone. Null when malformed. */
export function parseLocalDateTime(value, timeZone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return zonedTime(y, mo, d, h, mi, timeZone);
}
