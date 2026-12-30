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
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { buildNbaPicksBoard } from '../../_lib/nbaPicksBuilder.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  try {
    const { board, source, counts } = await buildNbaPicksBoard({ preferFresh: true });
    const d = board?._debug || {};
    console.log(`[cron/nba/build-picks] source=${source} upcoming=${d.upcoming ?? 0} lines=${JSON.stringify(d.lineHistory || null)}`);
    return res.status(200).json({ ok: true, source, counts, upcoming: d.upcoming ?? 0, lineHistory: d.lineHistory || null, model: d.model || null, persisted: d.persisted || null });
  } catch (e) {
    console.error('[cron/nba/build-picks] failed:', e?.message);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
