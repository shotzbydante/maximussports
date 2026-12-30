/**
 * GET /api/cron/nba/build-picks
 *
 * Builds the NBA board every hour whether or not anyone opens it. Until
 * Dec 30, 2026 the board was only built on a visit, so a game's line was
 * first seen whenever the first visitor arrived. The audit's one real edge
 * is at early numbers, and measuring it needs every line change on file
 * (api/_lib/lineHistory.js): each build records the lines that moved and,
 * for a number seen for the first time, the call our projection makes at it.
 *
 * One build is one odds request (three Odds API credits).
 *
 * Since Dec 30, 2026 it also advances the historical odds purchase by one
 * batch a run until that job reports it is finished.
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { buildNbaPicksBoard } from '../../_lib/nbaPicksBuilder.js';
import { runBackfill } from '../../_lib/oddsBackfill.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  const started = Date.now();
  try {
    const { board, source, counts } = await buildNbaPicksBoard({ preferFresh: true });
    const d = board?._debug || {};
    console.log(`[cron/nba/build-picks] source=${source} upcoming=${d.upcoming ?? 0} lines=${JSON.stringify(d.lineHistory || null)}`);
    // The historical odds purchase rides along in what is left of the minute (api/_lib/oddsBackfill.js).
    // It stops by itself when it is done, refused or near the quota kept for the live boards.
    const left = 50_000 - (Date.now() - started);
    const backfill = left > 8_000 ? await runBackfill({ max: 30, budgetMs: left - 6_000 }) : { ok: true, skipped: 'no_time' };
    if (!backfill.skipped) console.log(`[cron/nba/build-picks] odds backfill ${JSON.stringify(backfill)}`);
    return res.status(200).json({ ok: true, source, counts, upcoming: d.upcoming ?? 0, lineHistory: d.lineHistory || null, model: d.model || null, persisted: d.persisted || null, backfill });
  } catch (e) {
    console.error('[cron/nba/build-picks] failed:', e?.message);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
