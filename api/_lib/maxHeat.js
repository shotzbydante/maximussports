/**
 * MAX HEAT 5 — the week's five picks, as one public card.
 *
 * The card is frozen when it is published: `max_heat_cards` stores which five
 * picks make up the week, in order (docs/max-heat-migration.sql). Everything
 * that moves is read live: the price each pick was locked at comes from the
 * picks table, and the score, the current line and the running result come
 * from the same public week the home page uses.
 *
 * The heat-o-meter is relative: each pick's engine score against the week's
 * strongest pick. It is not a win probability and no number is published.
 *
 * Picks on the card can be leans as well as recommended picks; each carries
 * its `role` so the page can say which is which.
 *
 * A week that starts early (Thanksgiving, Christmas, a Saturday slate) can
 * have picks settled before the Sunday post. A stored entry marked
 * `"group": "earlier"` is one of those: it is kept, graded and counted in the
 * week's record (`earlier`, `weekSummary`), but it is not one of the five on
 * show. Nothing that was posted is ever dropped from the page.
 */

import { createCache, coalesce } from '../_cache.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { getPublicWeek, publicWhy } from './nflPublicWeek.js';
import { pickLiveStatus } from '../../src/features/nfl/picks/pickLive.js';

export const HEAT_SIZE = 5;
export const HEAT_SPREADS = 3;
export const HEAT_TOTALS = 2;
/** Where the strongest pick sits on the meter, out of 100. */
export const HEAT_TOP = 92;
/** A spread underdog getting this many points or more is a long shot to cover; the card takes at most MAX_BIG_DOGS of them. */
export const BIG_DOG_POINTS = 10;
export const MAX_BIG_DOGS = 1;

const PICK_COLUMNS = 'id, game_id, market_type, selection_side, line_value, price_american, tier, book, locked_at, expected_value, bet_score, rationale, payload, start_time';
const CACHE_KEY = 'max-heat:card';
const cache = createCache(30 * 1000);

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const isRecommended = (row) => !!row?.tier && row.tier !== 'tracking';
const isHeldBack = (row) => /^held back/i.test(String(row?.rationale?.why || ''));
const score = (row) => num(row?.bet_score) ?? 0;
const isBigDog = (row) => row?.market_type === 'runline' && (num(row.line_value) ?? 0) >= BIG_DOG_POINTS;

function stronger(a, b) {
  return (isRecommended(b) - isRecommended(a)) || (score(b) - score(a))
    || String(a.locked_at || '').localeCompare(String(b.locked_at || ''));
}

/**
 * Choose the week's five: three spreads and two totals, one pick a game,
 * strongest first. Only locked spread and total picks on games that have not
 * kicked off, and never a pick the engine is holding back.
 * If a market cannot fill its share, the other market makes up the five.
 * At most MAX_BIG_DOGS spread underdogs of BIG_DOG_POINTS or more make the card.
 *
 * @param {Array} rows   locked rows from the picks table
 * @param {object} [opts]
 * @param {number} [opts.now]
 * @returns {Array} up to five rows, strongest first
 */
export function selectMaxHeat(rows = [], { now = Date.now() } = {}) {
  const pool = rows
    .filter((r) => r?.locked_at && (r.market_type === 'runline' || r.market_type === 'total'))
    .filter((r) => num(r.line_value) != null && !isHeldBack(r))
    .filter((r) => !r.start_time || Date.parse(r.start_time) > now)
    .sort(stronger);

  const chosen = [];
  const games = new Set();
  const quota = { runline: HEAT_SPREADS, total: HEAT_TOTALS };
  let bigDogs = 0;
  const take = (row) => { chosen.push(row); games.add(String(row.game_id)); if (isBigDog(row)) bigDogs += 1; };
  const fits = (row) => !games.has(String(row.game_id)) && !(isBigDog(row) && bigDogs >= MAX_BIG_DOGS);

  for (const row of pool) {
    if (chosen.length >= HEAT_SIZE) break;
    if (!fits(row) || quota[row.market_type] <= 0) continue;
    quota[row.market_type] -= 1;
    take(row);
  }
  for (const row of pool) {
    if (chosen.length >= HEAT_SIZE) break;
    if (fits(row)) take(row);
  }
  return chosen.sort(stronger);
}

/** Meter position and label for each score, against the strongest. */
export function heatFor(scores = []) {
  const top = Math.max(0, ...scores);
  return scores.map((s, i) => {
    const heat = top > 0 ? Math.max(8, Math.round((s / top) * HEAT_TOP)) : 0;
    return { heat, heatLabel: i === 0 ? 'Hottest' : heat >= 75 ? 'Hot' : 'Warm' };
  });
}

function side(t) {
  return t ? { slug: t.slug || null, abbrev: t.abbrev || '', nickname: t.nickname || t.name || '', logo: t.logo || null, score: t.score ?? null } : null;
}

/** The line as it stands now for this pick's side, when the board has one. */
export function currentLine(row, game) {
  const lines = game?.lines;
  if (!lines) return null;
  const locked = num(row.line_value);
  let now = null;
  if (row.market_type === 'total') now = num(lines.total);
  else if (num(lines.spreadHome) != null) now = row.selection_side === 'home' ? num(lines.spreadHome) : -num(lines.spreadHome);
  if (now == null) return null;
  const text = row.market_type === 'total' ? `${now}` : now === 0 ? 'PK' : signed(now);
  return { line: now, text, closed: lines.kind === 'closed', moved: locked != null && now !== locked };
}

function pickLabel(row, game) {
  const line = num(row.line_value);
  if (row.market_type === 'total') return `${row.selection_side === 'over' ? 'Over' : 'Under'} ${line}`;
  const t = row.selection_side === 'home' ? game.teams.home : game.teams.away;
  return `${t.nickname || t.abbrev} ${line === 0 ? 'PK' : signed(line)}`;
}

/**
 * The questions offered on a pick, fitted to where its game is: before
 * kickoff the reason and what could change it, during the game how it is
 * going, afterwards what happened. Each is a question Ask Maximus answers
 * from the board, so each names the pick or the game in full.
 */
export function pickQuestions({ label, matchup, state }) {
  if (state === 'final') return [`What happened in ${matchup}?`, `Why did you like ${label} in ${matchup}?`];
  if (state === 'live') return [`How is ${label} doing in ${matchup}?`, `Why ${label} in ${matchup}?`];
  return [`Why ${label} in ${matchup}?`, `Any injuries that matter in ${matchup}?`, `Where is the biggest mismatch in ${matchup}?`];
}

/** The questions for the whole card: before the games, the board; once they start, how it is going. */
export function cardQuestions(summary = {}) {
  const started = (summary.live || 0) + (summary.won || 0) + (summary.lost || 0) + (summary.push || 0) > 0;
  return started
    ? ['How are the MAX HEAT 5 doing?', 'Which MAX HEAT pick do you like most?', 'What is the biggest NFL news today?']
    : ['Walk me through the MAX HEAT 5', 'Which MAX HEAT pick do you like most?', 'What is the biggest NFL news today?'];
}

/** One pick as the page prints it. */
export function heatPick(row, game, { n, heat, heatLabel, short = '', why = '' }) {
  const away = side(game.teams?.away);
  const home = side(game.teams?.home);
  const picked = row.market_type === 'runline' ? (row.selection_side === 'home' ? home : away) : null;
  const label = pickLabel(row, game);
  const matchup = `${away.nickname} at ${home.nickname}`;
  const label0 = game.state?.label || '';
  const result = pickLiveStatus(
    { market: row.market_type, side: row.selection_side, line: num(row.line_value) },
    { ...game, gameState: { isHalftime: /half/i.test(label0), periodLabel: game.status === 'live' ? label0 : '' } },
  );
  return {
    n,
    id: row.id,
    market: row.market_type === 'runline' ? 'spread' : 'total',
    side: row.selection_side,
    label,
    line: num(row.line_value),
    price: num(row.price_american),
    book: row.book || row.payload?.book?.title || null,
    role: isRecommended(row) ? 'recommended' : 'lean',
    heat,
    heatLabel,
    short,
    why: why || publicWhy(row) || '',
    lockedAt: row.locked_at || null,
    team: picked ? { abbrev: picked.abbrev, nickname: picked.nickname, logo: picked.logo } : null,
    arrow: row.market_type === 'total' ? (row.selection_side === 'over' ? 'up' : 'down') : null,
    game: {
      gameId: String(game.gameId),
      path: away.slug && home.slug ? `/nfl/games/${away.slug}-at-${home.slug}` : '/nfl/games',
      matchup,
      away,
      home,
      startTime: game.startTime || null,
      status: game.status || 'upcoming',
      stateLabel: label0,
    },
    current: currentLine(row, game),
    result,
    asks: pickQuestions({ label, matchup, state: result.state }),
  };
}

/** Wins, losses and what is still to play. A result that cannot change counts as settled. */
export function heatSummary(picks = []) {
  const out = { won: 0, lost: 0, push: 0, live: 0, upcoming: 0 };
  for (const p of picks) {
    const v = p.result?.verdict;
    if (v === 'won' || v === 'lost' || v === 'push') out[v] += 1;
    else if (p.result?.state === 'live') out.live += 1;
    else out.upcoming += 1;
  }
  return out;
}

/**
 * @param {object} args
 * @param {object|null} args.card  the stored row, or null when the week has no card yet
 * @param {Array} args.rows        the picks rows named by the card
 * @param {object} args.week       the public week (api/_lib/nflPublicWeek.js)
 */
export function buildMaxHeat({ card, rows = [], week, now = Date.now() }) {
  const base = {
    ok: true,
    sport: 'nfl',
    week: week?.week ?? null,
    label: week?.label ?? null,
    phase: week?.phase ?? null,
    published: false,
    publishedAt: null,
    picks: [],
    earlier: [],
    slateDay: null,
    summary: heatSummary([]),
    weekSummary: heatSummary([]),
    asks: cardQuestions({}),
    generatedAt: new Date(now).toISOString(),
  };
  if (!card || !Array.isArray(card.picks)) return base;

  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const gameOf = new Map((week?.games || []).map((g) => [String(g.gameId), g]));
  const found = card.picks
    .map((entry) => ({ entry, row: byId.get(String(entry.pick_id)) }))
    .filter(({ row }) => row && gameOf.has(String(row.game_id)));
  const isEarlier = ({ entry }) => entry.group === 'earlier';
  const entries = found.filter((e) => !isEarlier(e));
  const heats = heatFor(entries.map(({ row }) => score(row)));
  const picks = entries.map(({ entry, row }, i) => heatPick(row, gameOf.get(String(row.game_id)), {
    n: i + 1, ...heats[i], short: entry.short || '', why: entry.why || '',
  }));
  const earlier = found.filter(isEarlier).map(({ entry, row }) => heatPick(row, gameOf.get(String(row.game_id)), {
    n: null, heat: 0, heatLabel: '', short: entry.short || '', why: entry.why || '',
  }));
  const summary = heatSummary(picks);
  return {
    ...base,
    published: picks.length > 0,
    publishedAt: card.published_at || null,
    picks,
    earlier,
    slateDay: slateDay(picks),
    summary,
    weekSummary: heatSummary([...earlier, ...picks]),
    asks: cardQuestions(summary),
  };
}

/** "Sunday" when every pick on show kicks off on the same day (Eastern time), else null. */
export function slateDay(picks = []) {
  const days = new Set(picks.map((p) => {
    const t = Date.parse(p.game?.startTime || '');
    return Number.isNaN(t) ? '' : new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'America/New_York' }).format(t);
  }));
  return days.size === 1 && !days.has('') ? [...days][0] : null;
}

async function loadCard(sb, week) {
  const { data, error } = await sb
    .from('max_heat_cards')
    .select('picks, published_at')
    .eq('sport', 'nfl')
    .eq('season_year', week.seasonYear)
    .eq('season_type', week.seasonType)
    .eq('week', week.week)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data || null;
}

/** The week's card for the page, cached for half a minute per instance. */
export async function getMaxHeat({ now = Date.now() } = {}) {
  const cached = cache.get(CACHE_KEY);
  if (cached) return cached;
  const body = await coalesce(CACHE_KEY, async () => {
    const week = await getPublicWeek({ now });
    if (!week?.ok || week.week == null) return buildMaxHeat({ card: null, week, now });
    let card = null;
    let rows = [];
    try {
      const sb = getSupabaseAdmin();
      card = await loadCard(sb, week);
      const ids = (card?.picks || []).map((p) => p.pick_id).filter(Boolean);
      if (ids.length > 0) {
        const { data, error } = await sb.from('picks').select(PICK_COLUMNS).in('id', ids);
        if (error) throw new Error(error.message);
        rows = data || [];
      }
    } catch (err) {
      console.warn('[maxHeat] card unavailable:', err?.message);
      card = null;
    }
    return buildMaxHeat({ card, rows, week, now });
  });
  cache.set(CACHE_KEY, body);
  return body;
}

/**
 * Publish the week's card from the board, once. An existing card is left as
 * it is: the page has to keep matching what was posted.
 *
 * @returns {Promise<{ ok: boolean, published: boolean, reason?: string, picks?: number }>}
 */
export async function publishMaxHeat({ now = Date.now(), sb: sbArg, week: weekArg } = {}) {
  const week = weekArg || await getPublicWeek({ now });
  if (!week?.ok || week.week == null) return { ok: false, published: false, reason: 'no_week' };
  const sb = sbArg || getSupabaseAdmin();
  if (await loadCard(sb, week)) return { ok: true, published: false, reason: 'already_published' };

  const ids = (week.games || []).map((g) => String(g.gameId));
  const { data, error } = await sb.from('picks').select(PICK_COLUMNS).eq('sport', 'nfl').in('game_id', ids).not('locked_at', 'is', null);
  if (error) return { ok: false, published: false, reason: error.message };
  const chosen = selectMaxHeat(data || [], { now });
  if (chosen.length < HEAT_SIZE) return { ok: true, published: false, reason: 'not_enough_picks', picks: chosen.length };

  const { error: insertError } = await sb.from('max_heat_cards').insert({
    sport: 'nfl', season_year: week.seasonYear, season_type: week.seasonType, week: week.week,
    picks: chosen.map((row) => ({ pick_id: row.id, short: '', why: '' })),
    published_at: new Date(now).toISOString(),
  });
  if (insertError) return { ok: false, published: false, reason: insertError.message };
  cache.set(CACHE_KEY, null);
  return { ok: true, published: true, picks: chosen.length };
}
