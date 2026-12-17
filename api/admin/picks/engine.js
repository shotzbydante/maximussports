/**
 * GET /api/admin/picks/engine   (admin only)
 *
 * Data for the admin Picks engine page (/dashboard/engine): every graded NFL,
 * NBA and college pick since the engines' cut-off, one row per game, market
 * and side, with the line, price, book, closing line and teams; the signal
 * scorecard with its internal labels; and the draft public report card
 * (src/features/picks/reportCard.js) so the admin can see what a public
 * version would show before anything is exposed.
 *
 * Not public: nothing here is linked from the site, and the response is never cached by a CDN.
 */
import { createCache } from '../../_cache.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { loadGradedPicks } from '../../_lib/pickSignals.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { logoFor, slugName } from '../../_lib/myRecord.js';
import { getEspnLogoUrl, slugForEspnId } from '../../../src/utils/espnTeamLogos.js';
import { buildSignalScorecard, onePerPick, signalOf, SIGNALS_SINCE } from '../../../src/features/picks/signals.js';
import { buildReportCard, PUBLIC_SIGNAL_NAMES } from '../../../src/features/picks/reportCard.js';

const memo = createCache(5 * 60 * 1000);
const KEY = 'admin-engine:v1';

function team(sport, slug) {
  // College slugs are either names ("creighton-bluejays") or ESPN ids ("ncaa-156"): name the one, logo the other.
  const espnId = sport === 'ncaam' ? /^ncaa-(\d+)$/i.exec(String(slug ?? ''))?.[1] : null;
  const named = espnId ? slugForEspnId(espnId) : slug;
  return {
    slug: slug || null,
    name: slugName(named),
    logo: logoFor(sport, slug) || (sport === 'ncaam' ? getEspnLogoUrl(named) : null),
  };
}

export function buildEnginePayload(rows, now = new Date()) {
  const picks = onePerPick(rows).filter((r) => String(r.slate_date || '') >= SIGNALS_SINCE);
  const scorecard = buildSignalScorecard(rows, { now });
  const signals = Object.values(scorecard.signals).map((s) => ({ ...s, publicName: PUBLIC_SIGNAL_NAMES[s.key] || s.key }));
  return {
    generatedAt: now.toISOString(),
    since: SIGNALS_SINCE,
    breakEven: scorecard.breakEven,
    signals,
    publicCard: buildReportCard(rows, { now, signals: scorecard.signals }),
    picks: picks.map((r) => ({
      id: r.id,
      sport: r.sport,
      slate_date: r.slate_date,
      start_time: r.start_time,
      game_id: r.game_id,
      tier: r.tier,
      market_type: r.market_type,
      selection_side: r.selection_side,
      line_value: r.line_value ?? null,
      price_american: r.price_american ?? null,
      book: r.book ?? null,
      closing_line: r.closing_line ?? null,
      clv_points: r.clv_points,
      model_prob: r.model_prob ?? null,
      model_version: r.model_version,
      bet_score_components: r.bet_score_components?.signal ? { signal: r.bet_score_components.signal } : null,
      driver: r.driver ?? null,
      signal: signalOf(r),
      status: r.status,
      units: r.units,
      away: team(r.sport, r.away_team_slug),
      home: team(r.sport, r.home_team_slug),
    })),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  if (!(await requireAdminOrCron(req, res))) return;
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    let body = memo.get(KEY);
    if (!body || req.query?.fresh === '1') {
      const rows = await loadGradedPicks(getSupabaseAdmin(), { detail: true });
      body = buildEnginePayload(rows);
      memo.set(KEY, body);
    }
    return res.status(200).json({ ok: true, ...body });
  } catch (err) {
    console.error('[api/admin/picks/engine] failed:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Picks engine data is unavailable right now.' });
  }
}
