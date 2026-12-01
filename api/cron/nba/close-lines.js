/**
 * GET /api/cron/nba/close-lines
 *
 * Takes the closing-line snapshot for NBA games about to tip off. Runs
 * every ten minutes and does nothing (no odds request) unless a game tips
 * within the next 20 minutes, so a night's slate costs a couple of odds
 * requests per tip time.
 *
 * The NBA board is only built when someone opens it, which left the last
 * stored line for a game a median nine hours before tip-off. That is not a
 * closing line. This job is what makes closing-line value measurable.
 */

import { fetchScoreboard } from '../../nba/live/_normalize.js';
import { enrichGamesWithOdds } from '../../nba/live/_odds.js';
import { saveLineSnapshots } from '../../_lib/nbaPicksStore.js';
import { todayET, etDateCompact } from '../../_lib/dateWindows.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';

export const WINDOW_MS = 20 * 60 * 1000;

/** Games that have not started and tip within the window. Exported for tests. */
export function tippingSoon(games = [], now = Date.now(), windowMs = WINDOW_MS) {
  return games.filter((g) => {
    if (g?.gameState?.isLive || g?.gameState?.isFinal) return false;
    const tip = Date.parse(g?.startTime || '');
    return Number.isFinite(tip) && tip > now && tip - now <= windowMs;
  });
}

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  try {
    const now = Date.now();
    const games = await fetchScoreboard({ dateStr: etDateCompact(todayET()) });
    const soon = tippingSoon(games, now);
    if (soon.length === 0) return res.status(200).json({ ok: true, idle: true, games: games.length });
    const priced = await enrichGamesWithOdds(soon);
    const r = await saveLineSnapshots(priced, now);
    console.log(`[cron/nba/close-lines] tipping=${soon.length} saved=${r.saved}`);
    return res.status(200).json({ ok: r.ok, tipping: soon.length, saved: r.saved });
  } catch (e) {
    console.error('[cron/nba/close-lines] fatal:', e);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
