/**
 * Grade one NCAAM slate: every stored pick whose tip-off date is
 * `slateDate` against that day's finals, in units, with closing-line value
 * where a closing snapshot exists. Idempotent.
 */

import { fetchFinalsForDate } from '../ncaam/live/_normalize.js';
import { upsertPickResults } from './picksHistory.js';
import { getNcaamPicks, getLineSnapshots, saveClosingValues } from './ncaamPicksStore.js';
import { unitsFor } from '../../src/features/ncaam/picks/distribution.js';
import { closingLineValue } from '../../src/features/ncaam/picks/locks.js';
import { gradePicks } from '../../src/features/mlb/picks/v2/settle.js';
import { buildFinalsIndex } from './finalsIndex.js';

const resultOf = (p) => (Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results);

export async function settleNcaamSlate({ slateDate, force = false, tag = 'ncaamSettle' }) {
  const t0 = Date.now();
  const stored = await getNcaamPicks({ from: slateDate });
  if (!stored.ok) return { ok: false, slateDate, sport: 'ncaam', graded: 0, error: stored.error };
  const { picks, totalRaw } = stored;
  if (picks.length === 0) return { ok: true, slateDate, sport: 'ncaam', graded: 0, totalRaw, note: 'no picks persisted for slate_date' };

  // A late tip on the West Coast finishes after midnight Eastern but stays on its own day's scoreboard.
  const finals = await fetchFinalsForDate(slateDate);
  const index = buildFinalsIndex(finals);

  const alreadyGraded = new Set();
  if (!force) {
    for (const p of picks) {
      const r = resultOf(p);
      if (r && r.status !== 'pending') alreadyGraded.add(p.id);
    }
  }
  // Game id only. Two schools can meet twice in a week at a tournament, so a team-pair fallback is not safe here.
  const graded = gradePicks(picks, index.map, alreadyGraded);
  const byId = new Map(picks.map((p) => [p.id, p]));
  const rows = graded.map((r) => {
    const p = byId.get(r.pick_id);
    const price = p?.price_american == null ? null : Number(p.price_american);
    return { ...r, units: unitsFor(r.status, price) };
  });
  const matched = rows.filter((r) => r.status !== 'pending').length;
  const { count, ok: writeOk, error } = await upsertPickResults(rows);
  if (writeOk === false) console.error(`[${tag}] write failed: ${error?.kind} ${error?.message || ''}`);

  let clvSaved = 0;
  try {
    const due = picks.filter((p) => p.locked_at && p.clv_ev == null && Date.parse(p.start_time || '') <= Date.now());
    const snaps = await getLineSnapshots(due.map((p) => p.game_id));
    const updates = [];
    for (const p of due) {
      const close = snaps.get(String(p.game_id));
      if (!close) continue;
      const v = closingLineValue(p, close);
      if (v.clvEv != null || v.clvPoints != null) updates.push({ id: p.id, ...v });
    }
    clvSaved = (await saveClosingValues(updates)).saved;
  } catch (e) {
    console.warn(`[${tag}] closing-line value skipped: ${e?.message}`);
  }

  console.log(`[${tag}] slate=${slateDate} picks=${picks.length} alreadyGraded=${alreadyGraded.size} finalsSeen=${index.map.size} matched=${matched} written=${count}`);
  return {
    ok: writeOk !== false, slateDate, sport: 'ncaam',
    totalPicks: picks.length, totalRaw, alreadyGraded: alreadyGraded.size, finalsSeen: index.map.size,
    matched, unmatched: rows.length - matched, graded: count, clvSaved, durationMs: Date.now() - t0, error: error || null,
  };
}
