/**
 * The NFL weekly card: when the board opens and when each game locks. Pure.
 *
 * Set by Dante on Dec 1, 2026:
 *   - Tuesday, after Monday night's game: the next week's board opens as a
 *     draft. Picks show and can change; nothing is locked or graded.
 *   - Wednesday 9 AM Pacific: Thursday's game locks.
 *   - Friday 9 AM Pacific: every other game locks.
 *   - After a game locks its card is frozen. A recommended pick the engine
 *     finds later is shown and graded as a late find, not added to the card.
 *
 * A game locks at the later of the two lock times that fall before its
 * kickoff, counted within its NFL week (Tuesday to Monday, Pacific time).
 * Thursday games (and a rare Wednesday game) lock on Wednesday; Friday,
 * Saturday, Sunday and Monday games lock on Friday. A game with no lock
 * time before kickoff (a Tuesday game) locks as soon as it is seen.
 */

export const LOCK_SCHEDULE = Object.freeze({
  timeZone: 'America/Los_Angeles',
  /** Day the NFL week starts (0 = Sunday). */
  weekStartsOn: 2,
  /** Lock times, as days after the week starts and an hour of the day. */
  locks: Object.freeze([
    Object.freeze({ key: 'wednesday', dayOffset: 1, hour: 9, label: 'Wed 9 AM PT' }),
    Object.freeze({ key: 'friday', dayOffset: 3, hour: 9, label: 'Fri 9 AM PT' }),
  ]),
});

const DAY_MS = 86_400_000;

/** The wall-clock parts of an instant in a time zone. */
function partsIn(ms, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  });
  const o = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, min: +o.minute, s: +o.second, weekday };
}

/** The instant a wall-clock time in a time zone happens. Exported for tests. */
export function zonedTime({ y, m, d, h = 0, min = 0 }, timeZone) {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const p = partsIn(t, timeZone);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    t = guess - (asUtc - t);
  }
  return t;
}

/**
 * When a game locks, and which lock it is.
 * @param {string|number} kickoff ISO time or epoch ms
 * @returns {{ lockAt:number, key:string, label:string } | null}
 */
export function lockTimeFor(kickoff, schedule = LOCK_SCHEDULE) {
  const k = typeof kickoff === 'number' ? kickoff : Date.parse(kickoff || '');
  if (!Number.isFinite(k)) return null;
  const tz = schedule.timeZone;
  const p = partsIn(k, tz);
  const back = (p.weekday - schedule.weekStartsOn + 7) % 7;
  // Noon avoids a daylight-saving edge when stepping back whole days.
  const start = partsIn(zonedTime({ y: p.y, m: p.m, d: p.d, h: 12 }, tz) - back * DAY_MS, tz);
  let best = null;
  for (const lock of schedule.locks) {
    const day = partsIn(zonedTime({ y: start.y, m: start.m, d: start.d, h: 12 }, tz) + lock.dayOffset * DAY_MS, tz);
    const at = zonedTime({ y: day.y, m: day.m, d: day.d, h: lock.hour }, tz);
    if (at < k && (!best || at > best.lockAt)) best = { lockAt: at, key: lock.key, label: lock.label };
  }
  if (best) return best;
  return { lockAt: zonedTime({ y: start.y, m: start.m, d: start.d, h: 0 }, tz), key: 'on_sight', label: 'when posted' };
}

/**
 * Where a game stands. 'draft' before its lock time, 'locked' from then on.
 * @returns {{ phase:'draft'|'locked', lockAt:string|null, lockLabel:string|null }}
 */
export function cardPhase(kickoff, now = Date.now(), schedule = LOCK_SCHEDULE) {
  const t = lockTimeFor(kickoff, schedule);
  if (!t) return { phase: 'draft', lockAt: null, lockLabel: null };
  return { phase: now >= t.lockAt ? 'locked' : 'draft', lockAt: new Date(t.lockAt).toISOString(), lockLabel: t.label };
}

/**
 * Lock times that passed in (since, now]. The build cron runs a build for
 * each, so a card locks within minutes of its time.
 */
export function locksDue(kickoffs = [], since = 0, now = Date.now(), schedule = LOCK_SCHEDULE) {
  const due = new Set();
  for (const k of kickoffs) {
    if (!Number.isFinite(k) || k <= now) continue;
    const t = lockTimeFor(k, schedule);
    if (t && t.lockAt > since && t.lockAt <= now) due.add(t.lockAt);
  }
  return [...due].sort((a, b) => a - b);
}

/**
 * Which ESPN week the picks board should show. Once every game on the
 * current week is final (after Monday night), the board moves to the next
 * week without waiting for ESPN to roll over.
 *
 * @param {{ week:number, seasonType:number, games:Array }} page an ESPN scoreboard page
 * @returns {null | { week:number, seasonType:number }} null to stay on the page as is
 */
export function nextPicksWeek(page) {
  const games = page?.games || [];
  if (!page?.ok || games.length === 0) return null;
  const done = games.every((g) => g?.gameState?.isFinal || g?.status === 'final');
  if (!done) return null;
  const { week, seasonType } = page;
  if (seasonType === 2) return week >= 18 ? { seasonType: 3, week: 1 } : { seasonType: 2, week: week + 1 };
  if (seasonType === 3) {
    if (week >= 5) return null;                          // the Super Bowl is the last week
    return { seasonType: 3, week: week === 3 ? 5 : week + 1 };   // week 4 is the Pro Bowl
  }
  return null;
}
