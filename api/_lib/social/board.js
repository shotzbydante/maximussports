/**
 * "The Top 5": the daily hero post (content analysis, Dec 18 2026).
 *
 * Forward-looking, multi-game and ranked: today's highest-rated recommended
 * picks across every live sport on one board, the Top Play first. It replaces
 * the single-game tease in the feed (71 to 181 organic views, no follows),
 * because a named, ranked board is what people outside the account share and
 * save.
 *
 * Only recommended picks (Top Play and tier 2) on games that start today and
 * have not started. One pick a game. Ranked by tier, then our win chance,
 * which reads the same in every sport. With fewer than MIN_BOARD picks there
 * is no board; the job falls back to the single top play.
 *
 * Pure functions (chooseBoard, buildBoardDeck, texts) are tested in
 * board.test.js; loadBoardPicks does the I/O.
 */
import { ensureResponsibleLine } from '../../../src/features/contentStudio/voice.js';
import { SITE, SPORTS, SPORT_KEYS, X_RESPONSIBLE, dedupe, record, unitsText } from './calledIt.js';
import { CONVICTION, callLabel, teaseTeam } from './formats.js';
import { driverTag, whyLines } from './why.js';
import { X_TEXT_TARGET, xLength } from './x.js';

export const BOARD_TIERS = ['tier1', 'tier2'];
export const MAX_BOARD = 5;
/** Fewer picks than this is not a board. */
export const MIN_BOARD = 3;
/** With two or more sports on the slate, one sport takes at most this many places. */
export const MAX_PER_SPORT = 3;
/** A game this close to starting is left off: the post would land after it began. */
export const BOARD_LEAD_MS = 45 * 60_000;
const MAX_TAGS = 5;

const TIER_RANK = { tier1: 0, tier2: 1 };
const SHORT = { nba: 'NBA', ncaam: 'CBB', nfl: 'NFL' };
const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const localDay = (iso, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const clockIn = (iso, timeZone, zone) => `${new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))} ${zone}`;
const dayBefore = (date) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Recommended picks that could be on today's board, every sport. A pick's
 * slate_date is the day it was made for, which for the NBA can be the day
 * before the game, so both slates are read and chooseBoard goes by start time.
 */
export async function loadBoardPicks(db, date) {
  const { data, error } = await db
    .from('picks')
    .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, away_team_slug, home_team_slug, start_time, bet_score, model_prob, implied_prob, book, locked_at, created_at, top_signals, rationale, payload, pick_results(status, units)')
    .in('sport', SPORT_KEYS)
    .gte('slate_date', dayBefore(date))
    .lte('slate_date', date)
    .in('tier', BOARD_TIERS)
    .limit(3000);
  if (error) throw new Error(`picks query failed: ${error.message}`);
  const flat = (data ?? []).map((p) => {
    const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
    return { ...p, pick_results: undefined, status: r?.status ?? 'pending', units: r?.units == null ? null : Number(r.units) };
  });
  // One row per game and market, sport by sport (the latest lock of the highest tier).
  return SPORT_KEYS.flatMap((s) => dedupe(flat.filter((p) => p.sport === s)));
}

const better = (a, b) => (TIER_RANK[a.tier] - TIER_RANK[b.tier])
  || (Number(b.model_prob) || 0) - (Number(a.model_prob) || 0)
  || (Number(b.bet_score) || 0) - (Number(a.bet_score) || 0)
  || (Date.parse(a.start_time) - Date.parse(b.start_time));

/**
 * Today's board, best first: recommended, not started, starting today
 * (Pacific), one pick a game, at most MAX_BOARD. Pure.
 */
export function chooseBoard(picks, date, now = new Date(), tz = 'America/Los_Angeles') {
  const ok = picks.filter((p) => BOARD_TIERS.includes(p.tier)
    && p.status === 'pending'
    && p.start_time && localDay(p.start_time, tz) === date
    && Date.parse(p.start_time) - now.getTime() > BOARD_LEAD_MS);
  const byGame = new Map();
  for (const p of [...ok].sort(better)) {
    const k = `${p.sport}|${p.game_id}`;
    if (!byGame.has(k)) byGame.set(k, p);
  }
  const ranked = [...byGame.values()].sort(better);
  const sports = new Set(ranked.map((p) => p.sport));
  if (sports.size < 2) return ranked.slice(0, MAX_BOARD);
  // Two or more sports: no one sport fills the board, but empty places go back to the best left over.
  const taken = {};
  const first = [];
  const rest = [];
  for (const p of ranked) {
    if ((taken[p.sport] ?? 0) < MAX_PER_SPORT) { first.push(p); taken[p.sport] = (taken[p.sport] ?? 0) + 1; } else rest.push(p);
  }
  return [...first.slice(0, MAX_BOARD), ...rest].slice(0, MAX_BOARD).sort(better);
}

/**
 * The record that stands beside the board: recommended picks over the last 7
 * days, every sport, Top Plays first; only when it is a winning one. `week`
 * is graded picks (status, units, tier). Pure.
 */
export function boardProof(week) {
  const tally = (rows) => {
    const t = { w: 0, l: 0, p: 0, units: 0 };
    for (const r of rows) {
      if (r.status === 'won') t.w++; else if (r.status === 'lost') t.l++; else if (r.status === 'push') t.p++; else continue;
      t.units += Number.isFinite(r.units) ? r.units : r.status === 'won' ? 0.91 : r.status === 'lost' ? -1 : 0;
    }
    t.units = Math.round(t.units * 10) / 10;
    return t;
  };
  const rec = (week ?? []).filter((p) => BOARD_TIERS.includes(p.tier));
  const good = (t, min) => t.w > t.l && t.w >= min && t.units > 0;
  const top = tally(rec.filter((p) => p.tier === 'tier1'));
  if (good(top, 3)) return { record: record(top), units: top.units, label: 'Top Plays', span: 'last 7 days' };
  const all = tally(rec);
  if (good(all, 5)) return { record: record(all), units: all.units, label: 'recommended picks', span: 'last 7 days' };
  return null;
}

/**
 * The deck, or { skip } when the board is too thin. `picks` is chooseBoard's
 * answer; `teamsBySport` holds ESPN's names and logos by sport and game.
 */
export function buildBoardDeck({ date, picks, teamsBySport = {}, proof = null, style = null, now = new Date() }) {
  if (!picks?.length) return { skip: 'no_recommended_pick' };
  if (picks.length < MIN_BOARD) return { skip: 'board_too_thin' };
  const rows = picks.slice(0, MAX_BOARD).map((p, i) => {
    const teams = teamsBySport[p.sport] ?? new Map();
    const away = teaseTeam(p, teams, 'away');
    const home = teaseTeam(p, teams, 'home');
    const win = Number(p.model_prob);
    return {
      rank: i + 1, id: p.id, sport: p.sport, sportLabel: SPORTS[p.sport].label, short: SHORT[p.sport] ?? SPORTS[p.sport].label,
      gameId: String(p.game_id), market: p.market_type, side: p.selection_side, tier: p.tier,
      call: callLabel(p, away, home), away, home,
      conviction: CONVICTION[p.tier], topPlay: p.tier === 'tier1',
      winChance: win > 0 ? win : null,
      tipAt: p.start_time, tipEt: clockIn(p.start_time, 'America/New_York', 'ET'),
      lockedAt: p.locked_at ?? p.created_at ?? null,
      lockedPt: p.locked_at || p.created_at ? `${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' }).format(new Date(p.locked_at ?? p.created_at))} ${clockIn(p.locked_at ?? p.created_at, 'America/Los_Angeles', 'PT')}` : null,
      // The engine's own reasons: the read, and how that kind of spot has done. The price line stays on the site.
      reasons: i === 0 ? whyLines(p, 3) : [],
      why: i === 0 ? whyLines(p, 2).join(' ') : null,
      tag: driverTag(p),
    };
  });
  const top = rows[0];
  const sports = [...new Set(rows.map((r) => r.sport))];
  const n = rows.length;
  return {
    version: 1,
    kind: 'board',
    // Drawn with the top pick's court and proof mark.
    sport: top.sport,
    sportLabel: sports.length === 1 ? SPORTS[top.sport].label : 'All sports',
    sports,
    slateDate: date,
    day: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00Z`)),
    count: n,
    name: `Top ${n}`,
    headline: ['The Top', `${n}.`],
    style,
    rows,
    top,
    proof,
    // One sport: its board. Two or more: the home page, which carries every board.
    link: sports.length === 1 ? `${SITE}${SPORTS[top.sport].path}` : SITE,
    builtAt: now.toISOString(),
  };
}

/** A total names no team, so it carries its game: "Under 228.5 (Clippers at Heat)". */
export const callInGame = (r) => (r.market === 'total' ? `${r.call} (${r.away.name} at ${r.home.name})` : r.call);
const shortGame = (r) => (r.away.abbr && r.home.abbr ? `${r.away.abbr}-${r.home.abbr}` : `${r.away.name}-${r.home.name}`);
const rowLine = (r) => `${r.rank}. ${SPORTS[r.sport].emoji} ${r.short} · ${r.call} (${r.away.name} at ${r.home.name}, ${r.tipEt}) · ${r.conviction.label}${r.tag ? `, ${r.tag.toLowerCase()}` : ''}${r.winChance ? `, ${pct(r.winChance)} win chance` : ''}`;
const proofLine = (p) => `${p.record} on ${p.label}, ${p.span} (${unitsText(p.units)})`;
const tagOf = (s) => `#${String(s).normalize('NFKD').replace(/[^A-Za-z0-9]/g, '')}`;

/**
 * Instagram caption: the top call is the first line, then the board in
 * order, how it is locked and graded, one CTA (follow: this is the growth
 * post), one question, five tags at most.
 */
export function buildBoardCaption(deck) {
  const t = deck.top;
  const lines = [];
  lines.push(`🎯 ${callInGame(t)} leads today's ${deck.name}.`);
  lines.push(`${SPORTS[t.sport].emoji} ${t.away.name} at ${t.home.name}, ${t.tipEt}. ${t.conviction.label}: ${t.conviction.word.toLowerCase()}${t.winChance ? `, ${pct(t.winChance)} win chance` : ''}.`);
  if (t.why) lines.push(`🧠 Why it leads: ${t.why}`);
  lines.push([`📋 The board for ${deck.day}, ranked:`, ...deck.rows.map(rowLine)].join('\n'));
  lines.push('🔒 Every pick is locked before the start with its time and price, then graded in public, win or lose. A win chance is not a promise.');
  if (deck.proof) lines.push(`🧾 ${proofLine(deck.proof)}.`);
  lines.push('➕ Follow for tomorrow\'s board.');
  lines.push('Which one do you like most? 👇');
  const body = ensureResponsibleLine(lines.join('\n\n'));
  const tags = ['#SportsBetting', ...deck.sports.map((s) => SPORTS[s].tags[0]), tagOf(t.side === 'home' || t.market === 'total' ? t.home.name : t.away.name), '#MaximusSports'];
  return `${body}\n\n${[...new Set(tags)].slice(0, MAX_TAGS).join(' ')}`;
}

/** The X post: the top call first, the next two under it, a tagged link. Under 250 characters as X counts them. */
export function buildBoardXText(deck) {
  const link = `${deck.link.replace(/\/$/, '')}${deck.sports.length === 1 ? '' : '/'}?utm_source=x&utm_medium=social&utm_campaign=board_${deck.slateDate.replace(/-/g, '')}`;
  const t = deck.top;
  const main = `🎯 ${t.call} leads today's ${deck.name}`;
  const game = `${SPORTS[t.sport].emoji} ${t.away.name} at ${t.home.name}, ${t.tipEt}`;
  const next = deck.rows.slice(1).map((r) => `${r.rank}. ${r.call} (${r.market === 'total' ? shortGame(r) : r.short})`);
  const locked = '🔒 Locked before the start, graded in public.';
  const cta = `The board 👇\n${link}`;
  const options = [
    [main, game, next.join('\n'), locked, cta, X_RESPONSIBLE],
    [main, game, next.slice(0, 2).join('\n'), locked, cta, X_RESPONSIBLE],
    [main, game, next.slice(0, 2).join('\n'), cta, X_RESPONSIBLE],
    [main, next.slice(0, 2).join('\n'), cta, X_RESPONSIBLE],
    [main, game, cta, X_RESPONSIBLE],
    [main, cta, X_RESPONSIBLE],
    [main, link],
  ];
  for (const o of options) {
    const text = o.filter(Boolean).join('\n');
    if (xLength(text) <= X_TEXT_TARGET) return text;
  }
  return `${main} ${link}`;
}
