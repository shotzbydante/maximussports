/**
 * GET /api/cron/ncaam/build-picks   (every 10 minutes)
 *
 * Keeps the NCAAM board built, so picks are locked and closing lines are
 * captured whether or not anyone has the page open. The handler decides
 * whether this run should build:
 *
 *   - a featured game tips off within 3 hours, or any game within 40 minutes: every run
 *     (the last build before a tip is what the closing line is taken from)
 *   - games still to play today: every 30 minutes
 *   - nothing left today: once an hour (tomorrow's lines post overnight)
 *
 * `NCAAM_BUILD_INTERVAL_MIN` widens the 30-minute interval.
 */

import { buildNcaamPicksBoard } from '../../_lib/ncaamPicksBuilder.js';
import { getNcaamSlate } from '../../_lib/ncaamSlate.js';
import { getJson, setJson } from '../../_globalCache.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';

const KV_LAST = 'ncaam:picks:cron:last';

export function dueInterval(games, now = Date.now(), base = 30) {
  const upcoming = (games || []).filter((g) => g.status === 'upcoming');
  if (upcoming.length === 0) return 60;
  const soon = upcoming.some((g) => Date.parse(g.startTime) - now <= (g.featured ? 3 * 3_600_000 : 40 * 60_000));
  return soon ? 10 : base;
}

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  const force = req.query?.force === '1';
  try {
    const slate = await getNcaamSlate();
    const base = Math.max(10, Number(process.env.NCAAM_BUILD_INTERVAL_MIN) || 30);
    const interval = dueInterval(slate.games, Date.now(), base);
    const last = Number(await getJson(KV_LAST).catch(() => 0)) || 0;
    const sinceMin = (Date.now() - last) / 60_000;
    // Two minutes of slack so a run that starts a few seconds early still counts.
    if (!force && last && sinceMin < interval - 2) {
      return res.status(200).json({ ok: true, built: false, interval, sinceMin: Math.round(sinceMin) });
    }
    await setJson(KV_LAST, Date.now(), { exSeconds: 6 * 3600 }).catch(() => {});
    const { board, source, persisted } = await buildNcaamPicksBoard();
    return res.status(200).json({
      ok: true, built: true, source, interval,
      picks: board.heroPicks?.length || 0, calls: board.fullSlatePicks?.length || 0, games: board.byGame?.length || 0,
      persisted: persisted || null,
    });
  } catch (e) {
    console.error('[cron/ncaam/build-picks] fatal:', e);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
