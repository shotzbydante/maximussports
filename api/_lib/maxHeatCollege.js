/**
 * MAX HEAT 5, college basketball — the weekend's five picks as one public card.
 *
 * The same page and the same card shape as the NFL one (api/_lib/maxHeat.js),
 * read from the same table with sport 'ncaam'. College has no weeks, so the
 * card on show is the newest one published in the last few days. A two-day
 * weekend is one card: when Sunday's five go up, Saturday's picks stay on it
 * marked `"group": "earlier"` and are graded with the rest.
 *
 * Scores and the current number come from the college slate for each day a
 * pick is played on. A game the slate no longer lists is still shown, from
 * what was stored with the pick when it locked.
 */

import { createCache, coalesce } from '../_cache.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { getNcaamSlate } from './ncaamSlate.js';
import { heatFor, heatPick, heatSummary, slateDay } from './maxHeat.js';

/** A card older than this is last weekend's: the page says the next one is not out yet. */
export const CARD_DAYS = 5;

const PICK_COLUMNS = 'id, game_id, market_type, selection_side, line_value, price_american, tier, book, locked_at, expected_value, bet_score, rationale, payload, start_time';
const CACHE_KEY = 'max-heat:card:ncaam';
const cache = createCache(30_000);

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** 'YYYY-MM-DD' in Eastern time, the day the college slate files a game under. */
export function easternDay(iso) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
}

function teamOf(t = {}) {
  return { slug: t.slug || null, abbrev: t.abbrev || '', nickname: t.name || t.shortName || t.abbrev || '', logo: t.logo || null, score: t.score ?? null };
}

/** A college slate game in the shape the card builder reads. */
export function collegeGame(game) {
  const started = game.status === 'live' || game.status === 'final';
  const spread = num(game.market?.pregameSpread);
  const total = num(game.market?.pregameTotal);
  return {
    gameId: String(game.gameId),
    startTime: game.startTime || null,
    status: game.status || 'upcoming',
    state: { label: game.status === 'live' ? (game.gameState?.periodLabel || '') : game.status === 'final' ? 'Final' : '' },
    teams: { away: teamOf(game.teams?.away), home: teamOf(game.teams?.home) },
    lines: spread == null && total == null ? null : { spreadHome: spread, total, kind: started ? 'closed' : 'open' },
  };
}

/** The game as it was stored with the pick, for when the slate does not have it. */
export function storedGame(row) {
  const m = row?.payload?.matchup || {};
  return {
    gameId: String(row.game_id),
    startTime: m.startTime || row.start_time || null,
    status: 'upcoming',
    state: { label: '' },
    teams: { away: teamOf(m.awayTeam), home: teamOf(m.homeTeam) },
    lines: null,
  };
}

const matchupOf = (p) => p.game.matchup;

/** "North Carolina +1.5 at Boston College": a spread pick and its opponent, without saying the school twice. */
function pickInGame(p) {
  if (p.market !== 'spread') return `${p.label} in ${matchupOf(p)}`;
  return p.side === 'home' ? `${p.label} vs ${p.game.away.nickname}` : `${p.label} at ${p.game.home.nickname}`;
}

/** What to ask about a college pick. Each question names the pick or the game in full. */
export function collegeQuestions(p) {
  const state = p.result?.state;
  if (state === 'final') return [`What happened in ${matchupOf(p)}?`, `Why did you like ${pickInGame(p)}?`];
  if (state === 'live') return [`How is ${pickInGame(p)} doing?`, `Why ${pickInGame(p)}?`];
  return [`Why ${pickInGame(p)}?`, `Who wins ${matchupOf(p)}?`, `What is the best number on ${matchupOf(p)}?`];
}

export function collegeCardQuestions(summary = {}) {
  const started = (summary.live || 0) + (summary.won || 0) + (summary.lost || 0) + (summary.push || 0) > 0;
  return [
    started ? 'How are the college MAX HEAT 5 doing?' : 'Walk me through the college MAX HEAT 5',
    'What are the best college basketball picks today?',
    'What is your college basketball record this season?',
  ];
}

function collegePick(row, game, opts) {
  const p = heatPick(row, game, opts);
  p.game.path = `/ncaam/games/${p.game.gameId}`;
  p.asks = collegeQuestions(p);
  return p;
}

/**
 * @param {object} args
 * @param {object|null} args.card  the stored row, or null
 * @param {Array} args.rows        the picks rows named by the card
 * @param {Array} args.games       college slate games for the days those picks are played on
 */
export function buildCollegeHeat({ card, rows = [], games = [], now = Date.now() }) {
  const base = {
    ok: true,
    sport: 'ncaam',
    week: null,
    label: 'College basketball',
    phase: null,
    published: false,
    publishedAt: null,
    picks: [],
    earlier: [],
    slateDay: null,
    summary: heatSummary([]),
    weekSummary: heatSummary([]),
    asks: collegeCardQuestions({}),
    generatedAt: new Date(now).toISOString(),
  };
  if (!card || !Array.isArray(card.picks)) return base;
  const age = now - Date.parse(card.published_at || '');
  if (!(age < CARD_DAYS * 86_400_000)) return base;

  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const gameOf = new Map(games.map((g) => [String(g.gameId), collegeGame(g)]));
  const found = card.picks
    .map((entry) => ({ entry, row: byId.get(String(entry.pick_id)) }))
    .filter(({ row }) => row)
    .map(({ entry, row }) => ({ entry, row, game: gameOf.get(String(row.game_id)) || storedGame(row) }));
  const isEarlier = ({ entry }) => entry.group === 'earlier';
  const entries = found.filter((e) => !isEarlier(e));
  const heats = heatFor(entries.map(({ row }) => num(row.bet_score) ?? 0));
  const picks = entries.map(({ entry, row, game }, i) => collegePick(row, game, {
    n: i + 1, ...heats[i], short: entry.short || '', why: entry.why || '',
  }));
  const earlier = found.filter(isEarlier).map(({ entry, row, game }) => collegePick(row, game, {
    n: null, heat: 0, heatLabel: '', short: entry.short || '', why: entry.why || '',
  }));
  const summary = heatSummary(picks);
  return {
    ...base,
    phase: summary.live > 0 ? 'live' : null,
    published: picks.length > 0,
    publishedAt: card.published_at || null,
    picks,
    earlier,
    slateDay: slateDay(picks),
    summary,
    weekSummary: heatSummary([...earlier, ...picks]),
    asks: collegeCardQuestions(summary),
  };
}

/** The college card for the page, cached for half a minute per instance. */
export async function getCollegeHeat({ now = Date.now() } = {}) {
  const cached = cache.get(CACHE_KEY);
  if (cached) return cached;
  const body = await coalesce(CACHE_KEY, async () => {
    let card = null;
    let rows = [];
    let games = [];
    try {
      const sb = getSupabaseAdmin();
      const { data, error } = await sb
        .from('max_heat_cards')
        .select('picks, published_at')
        .eq('sport', 'ncaam')
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      card = data || null;
      const ids = (card?.picks || []).map((p) => p.pick_id).filter(Boolean);
      if (ids.length > 0) {
        const got = await sb.from('picks').select(PICK_COLUMNS).in('id', ids);
        if (got.error) throw new Error(got.error.message);
        rows = got.data || [];
        const days = [...new Set(rows.map((r) => easternDay(r.start_time || r.payload?.matchup?.startTime)).filter(Boolean))];
        const slates = await Promise.all(days.map((date) => getNcaamSlate({ date }).catch(() => ({ games: [] }))));
        games = slates.flatMap((sl) => sl?.games || []);
      }
    } catch (err) {
      console.warn('[maxHeatCollege] card unavailable:', err?.message);
      card = null;
    }
    return buildCollegeHeat({ card, rows, games, now });
  });
  cache.set(CACHE_KEY, body);
  return body;
}
