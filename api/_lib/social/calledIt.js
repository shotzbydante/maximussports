/**
 * "Called It": the daily win-recap carousel for NBA, NCAAM and NFL.
 *
 * Reads yesterday's graded picks (Supabase picks + pick_results), keeps one pick
 * per game and market, and builds a deck only from markets with a winning
 * record. Losing markets are left out entirely; misses inside a winning market
 * are shown (dimmed), as on the hand-made recaps. When no market qualifies there
 * is no post that day.
 *
 * Pure functions (summarize, buildDeck, buildCaption, buildXText) are tested in
 * calledIt.test.js; loadPicks and loadTeams do the I/O.
 */
import { ensureResponsibleLine, findVoiceIssues } from '../../../src/features/contentStudio/voice.js';
import { dayNumber, normalizeDays } from '../../../src/features/social/calledItStyle.js';
import { whyShort } from './why.js';
import { X_TEXT_TARGET, xLength } from './x.js';

export const SITE = 'https://maximussports.ai';

export const SPORTS = {
  nba: {
    key: 'nba', label: 'NBA', espn: 'basketball/nba', field: 'court', mascot: 'basketball-3d.webp',
    // Recommended picks only: Top Play (tier1) and tier2.
    tiers: ['tier1', 'tier2'], path: '/nba/insights', start: 'tip-off', end: 'final buzzer', emoji: '🏀',
    tags: ['#NBA', '#NBAPicks', '#SportsBetting'], nameField: 'name', noun: 'night',
  },
  ncaam: {
    key: 'ncaam', label: 'College hoops', espn: 'basketball/mens-college-basketball', field: 'court', mascot: 'basketball-3d.webp',
    // Shown beside the kicker on the cover and beside the wordmark in every footer.
    leagueLogo: 'ncaa-logo.png',
    tiers: ['tier1', 'tier2'], path: '/ncaam/insights', start: 'tip-off', end: 'final buzzer', emoji: '🏀',
    tags: ['#CollegeBasketball', '#MarchMadness', '#CBB', '#SportsBetting'], nameField: 'location', noun: 'night',
  },
  nfl: {
    key: 'nfl', label: 'NFL', espn: 'football/nfl', field: 'yards', mascot: 'football-3d.webp',
    // The NFL engine recommends 0-3 picks a week, so the board's leans (tier3) count too, as on the Week 13 recap.
    tiers: ['tier1', 'tier2', 'tier3'], path: '/nfl/insights', start: 'kickoff', end: 'final whistle', emoji: '🏈',
    tags: ['#NFL', '#NFLPicks', '#SportsBetting'], nameField: 'name', noun: 'day',
  },
};
export const SPORT_KEYS = Object.keys(SPORTS);

/**
 * The merged recap (content analysis, Dec 18 2026): one receipts post for
 * every league, because two recaps on one morning split the same followers.
 * Not a sport: it has no picks of its own, only the words and looks the
 * merged deck is drawn with.
 */
export const ALL_KEY = 'all';
export const ALL_SPORTS = {
  key: ALL_KEY, label: 'All sports', field: 'court', mascot: 'basketball-3d.webp', tiers: [],
  path: '/record', start: 'the start', end: 'final score', emoji: '🧾', tags: ['#SportsBetting', '#SportsPicks'], nameField: 'name', noun: 'night',
};
/** The config a deck is written and drawn with: a sport's, or the merged recap's. */
export const cfgFor = (sport) => (sport === ALL_KEY ? ALL_SPORTS : SPORTS[sport]);

/** A market needs at least this many wins, and more wins than losses, to be celebrated. */
export const MIN_WINS = 3;
/** Top Play and Over/Under splits are smaller samples. */
export const MIN_SPLIT_WINS = 2;
export const MAX_ROWS_PER_SLIDE = 8;
export const MAX_SPOTLIGHTS = 2;

const TIER_RANK = { tier1: 0, tier2: 1, tier3: 2 };
const MARKET_LABEL = { runline: 'spreads', total: 'totals', moneyline: 'moneylines' };

// ── Loading ────────────────────────────────────────────────────────────────

/** The first slate date of a window that ends on slateDate (1 or 7 days). */
export function windowStart(slateDate, days = 1) {
  const d = new Date(`${slateDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (normalizeDays(days) - 1));
  return d.toISOString().slice(0, 10);
}

/** Graded picks for one sport over 1 or 7 slates ending on slateDate, one per game and market. */
export async function loadPicks(db, sport, slateDate, days = 1) {
  const cfg = SPORTS[sport];
  const { data, error } = await db
    .from('picks')
    .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, away_team_slug, home_team_slug, start_time, bet_score, locked_at, created_at, rationale, pick_results(status, final_away_score, final_home_score, units)')
    .eq('sport', sport)
    .gte('slate_date', windowStart(slateDate, days))
    .lte('slate_date', slateDate)
    .in('tier', cfg.tiers)
    .limit(2000);
  if (error) throw new Error(`picks query failed: ${error.message}`);
  return dedupe((data ?? []).map(flatten));
}

function flatten(p) {
  const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
  return { ...p, pick_results: undefined, status: r?.status ?? 'pending', awayScore: r?.final_away_score ?? null, homeScore: r?.final_home_score ?? null, units: r?.units == null ? null : Number(r.units) };
}

/**
 * One pick per game and market: a graded pick first (a board re-run after
 * tip-off can leave a newer row that is never graded), then the highest tier,
 * then the latest lock.
 */
export function dedupe(picks) {
  const best = new Map();
  const when = (p) => Date.parse(p.locked_at ?? p.created_at ?? 0) || 0;
  const graded = (p) => (['won', 'lost', 'push'].includes(p.status) ? 0 : 1);
  const rank = (p) => [graded(p), TIER_RANK[p.tier] ?? 9, -when(p)];
  const better = (a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] < rb[i];
    return false;
  };
  for (const p of picks) {
    const k = `${p.game_id}|${p.market_type}`;
    const cur = best.get(k);
    if (!cur || better(p, cur)) best.set(k, p);
  }
  return [...best.values()];
}

const prettySlug = (slug) => String(slug || '').replace(/^ncaa-\d+$/, '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ').trim();

/**
 * Team names, abbreviations, colors and logo links from ESPN's game summary,
 * keyed by game id: { away, home }. Missing games fall back to the slug.
 */
export async function loadTeams(sport, gameIds, fetcher = fetch) {
  const cfg = SPORTS[sport];
  const out = new Map();
  await Promise.all([...new Set(gameIds)].map(async (id) => {
    try {
      const res = await fetcher(`https://site.api.espn.com/apis/site/v2/sports/${cfg.espn}/summary?event=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return;
      const body = await res.json();
      const comps = body?.header?.competitions?.[0]?.competitors ?? [];
      const side = (ha) => {
        const c = comps.find((x) => x.homeAway === ha);
        const t = c?.team;
        if (!t) return null;
        return {
          id: t.id ? String(t.id) : null,
          name: t[cfg.nameField] || t.shortDisplayName || t.name || t.displayName,
          full: t.displayName || t.name,
          abbr: t.abbreviation || '',
          color: t.color ? `#${String(t.color).replace(/^#/, '')}` : '#1d428a',
          logo: t.logos?.[0]?.href || t.logo || null,
        };
      };
      const score = (ha) => {
        const n = Number(comps.find((x) => x.homeAway === ha)?.score);
        return Number.isFinite(n) ? n : null;
      };
      // Whether the game is over, with the score: the same-night post grades from this.
      const final = { completed: body?.header?.competitions?.[0]?.status?.type?.completed === true, awayScore: score('away'), homeScore: score('home') };
      out.set(String(id), { away: side('away'), home: side('home'), final });
    } catch { /* fall back to the slug */ }
  }));
  return out;
}

export function teamFor(teams, pick, side) {
  const t = teams?.get?.(String(pick.game_id))?.[side];
  if (t) return t;
  const slug = side === 'home' ? pick.home_team_slug : pick.away_team_slug;
  const name = prettySlug(slug) || (side === 'home' ? 'Home' : 'Away');
  return { name, full: name, abbr: String(slug || '').replace(/^ncaa-/, '').slice(0, 4).toUpperCase(), color: '#1d428a', logo: null };
}

// ── Grading ────────────────────────────────────────────────────────────────

const decided = (p) => p.status === 'won' || p.status === 'lost' || p.status === 'push';

function tally(picks) {
  const t = { w: 0, l: 0, p: 0, units: 0, picks: [] };
  for (const pk of picks) {
    if (!decided(pk)) continue;
    if (pk.status === 'won') t.w++;
    else if (pk.status === 'lost') t.l++;
    else t.p++;
    t.units += Number.isFinite(pk.units) ? pk.units : pk.status === 'won' ? 0.91 : pk.status === 'lost' ? -1 : 0;
    t.picks.push(pk);
  }
  t.units = Math.round(t.units * 10) / 10;
  return t;
}

export const winning = (t, min) => t.w > t.l && t.w >= min && t.units > 0;

/** Records by market, Top Play and Over/Under, plus which of them clear the bar. */
export function summarize(picks) {
  const byMarket = {};
  for (const m of ['runline', 'total', 'moneyline']) byMarket[m] = tally(picks.filter((p) => p.market_type === m));
  const topPlay = tally(picks.filter((p) => p.tier === 'tier1'));
  const overs = tally(picks.filter((p) => p.market_type === 'total' && p.selection_side === 'over'));
  const unders = tally(picks.filter((p) => p.market_type === 'total' && p.selection_side === 'under'));
  const pending = picks.filter((p) => !decided(p) && p.status !== 'void' && p.status !== 'cancelled').length;
  const markets = Object.entries(byMarket).filter(([, t]) => winning(t, MIN_WINS)).map(([m]) => m);
  return { byMarket, topPlay, overs, unders, pending, markets };
}

export const record = (t) => `${t.w}-${t.l}${t.p ? `-${t.p}` : ''}`;
export const unitsText = (u) => `${u > 0 ? '+' : ''}${u.toFixed(1)}u`;

function fmtLine(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return n === 0 ? 'PK' : `${n > 0 ? '+' : ''}${n}`;
}

/** "Under 224", "Grizzlies +4.5", "Bulls ML +136". */
export function pickLabel(p, teams) {
  if (p.market_type === 'total') return `${p.selection_side === 'over' ? 'Over' : 'Under'} ${p.line_value}`;
  const team = teamFor(teams, p, p.selection_side === 'home' ? 'home' : 'away');
  if (p.market_type === 'moneyline') return `${team.name} ML${p.price_american != null ? ` ${p.price_american > 0 ? '+' : ''}${p.price_american}` : ''}`;
  return `${team.name} ${fmtLine(p.line_value)}`;
}

/** How far past the number the pick finished (points), or the underdog price for a moneyline. */
export function margin(p) {
  if (p.awayScore == null || p.homeScore == null) return 0;
  const line = Number(p.line_value);
  if (p.market_type === 'total') return p.selection_side === 'over' ? p.awayScore + p.homeScore - line : line - (p.awayScore + p.homeScore);
  const mine = p.selection_side === 'home' ? p.homeScore - p.awayScore : p.awayScore - p.homeScore;
  if (p.market_type === 'moneyline') return p.price_american > 0 ? p.price_american / 10 : mine;
  return mine + line;
}

/** One sentence on why the pick cashed. */
export function reason(p, teams) {
  const as = p.awayScore;
  const hs = p.homeScore;
  if (as == null || hs == null) return '';
  const total = as + hs;
  const m = margin(p);
  if (p.market_type === 'total') {
    const by = Math.abs(total - Number(p.line_value));
    return `${total} total, ${p.selection_side === 'over' ? 'over' : 'under'} by ${by % 1 ? by.toFixed(1) : by}.`;
  }
  const team = teamFor(teams, p, p.selection_side === 'home' ? 'home' : 'away');
  const won = p.selection_side === 'home' ? hs > as : as > hs;
  if (p.market_type === 'moneyline') return `${team.name} won outright${p.price_american > 0 ? ` at ${fmtLine(p.price_american)}` : ''}.`;
  if (won && Number(p.line_value) > 0) return `${team.name} won outright as the underdog.`;
  return `Covered by ${Math.abs(m) % 1 ? Math.abs(m).toFixed(1) : Math.abs(m)}.`;
}

function dayLabel(slateDate, days = 1) {
  const d = new Date(`${slateDate}T12:00:00Z`);
  if (normalizeDays(days) === 1) return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(d);
  const from = new Date(`${windowStart(slateDate, days)}T12:00:00Z`);
  const md = (x) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(x);
  const sameMonth = from.getUTCMonth() === d.getUTCMonth();
  return `${md(from)}–${sameMonth ? d.getUTCDate() : md(d)}`;
}

// ── Headline and subtitle ─────────────────────────────────────────────────

/**
 * Variations on "Called it" so a daily feed does not repeat itself. Each is
 * [lead, accent]: the accent takes the highlight colour. Chosen by date and
 * sport, so it moves every day and two sports differ on the same day.
 */
export const HEADLINES = [
  ['Called', 'it.'],
  ['Called it', 'again.'],
  ['We', 'called it.'],
  ['Called', 'that.'],
  ['Called it.', 'Cashed it.'],
];
const HEADLINE_OFFSET = { nba: 0, ncaam: 2, nfl: 4 };
export function headlineFor(sport, slateDate, shift = 0) {
  const i = dayNumber(slateDate) + (HEADLINE_OFFSET[sport] ?? 1) + shift;
  return HEADLINES[((i % HEADLINES.length) + HEADLINES.length) % HEADLINES.length];
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "Monday night", "Sunday" or "Dec 6–8": when the games were. */
function whenLabel(cfg, slateDate, span, variant) {
  if (variant === 'night') return cfg.noun === 'night' ? 'Tonight' : 'Today';
  if (span !== 1) return dayLabel(slateDate, span);
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${slateDate}T12:00:00Z`));
  return cfg.noun === 'night' ? `${wd} night` : wd;
}

/** One line on the slate, varied by day: how many cashed and the best call. */
export function subtitleFor(cfg, slateDate, span, rows, variant = null) {
  const graded = rows.filter((r) => !r.push);
  const w = graded.filter((r) => r.won).length;
  const pushes = rows.length - graded.length;
  const best = rows.find((r) => r.won && r.margin > 0);
  const when = whenLabel(cfg, slateDate, span, variant);
  const lead = [
    `${when}: ${w} of ${graded.length} cashed.`,
    `${plural(w, 'winner', 'winners')} from ${span === 1 ? when : `the last ${span} days`}.`,
    `${when} went ${w}-${graded.length - w}${pushes ? `-${pushes}` : ''}.`,
  ][((dayNumber(slateDate) % 3) + 3) % 3];
  if (!best) return lead;
  const tail = best.market === 'total' ? best.reason.replace(/^\d+ total, /, '').replace(/\.$/, '') : best.reason.replace(/\.$/, '').toLowerCase();
  return `${lead} Best call: ${best.pick}, ${tail}.`;
}

/** The teams a recap highlights: the picked side of each spotlight, or both sides of a total. At most 4. */
export function highlightedTeams(rows) {
  const out = [];
  const add = (t) => { if (t?.id && !out.some((x) => x.id === t.id)) out.push(t); };
  const spots = rows.filter((r) => r.won && r.margin > 0).slice(0, MAX_SPOTLIGHTS);
  for (const r of spots) {
    if (r.market === 'total') { add(r.away); add(r.home); } else add(r.side === 'home' ? r.home : r.away);
  }
  for (const r of rows.filter((x) => x.won)) {
    if (out.length >= 4) break;
    if (r.market !== 'total') add(r.side === 'home' ? r.home : r.away);
  }
  return out.slice(0, 4);
}

/** "night", "week" or "3 days": the stretch a recap covers, in words. */
export function spanWord(cfg, span) {
  if (span === 7) return 'week';
  if (span > 1) return `${span} days`;
  return cfg.noun;
}

/**
 * The deck for one sport and slate, or { skip: reason } when nothing clears
 * the bar. Only winning markets appear anywhere in it.
 */
export function buildDeck({ sport, slateDate, picks, teams, days = 1, style = null, variant = null }) {
  const cfg = SPORTS[sport];
  const span = normalizeDays(days);
  if (!cfg) return { skip: 'unknown_sport' };
  const s = summarize(picks);
  if (!picks.length) return { skip: 'no_picks' };
  // A week can carry last night's few ungraded picks; one night cannot.
  if (s.pending && s.pending >= (span === 1 ? picks.length / 2 : picks.length / 4)) return { skip: 'not_graded_yet' };
  if (!s.markets.length) return { skip: 'no_winning_market' };

  // Every celebrated line, best first.
  const stats = [];
  for (const m of s.markets) {
    const t = s.byMarket[m];
    stats.push({ id: m, record: record(t), units: t.units, label: `${cfg.tiers.includes('tier3') ? '' : 'recommended '}${MARKET_LABEL[m]}`.trim(), score: t.w - t.l });
  }
  const tp = s.topPlay;
  // Top Play counts only when every Top Play market is itself winning, so the cover never mixes in a losing market.
  const tpMarkets = new Set(tp.picks.map((p) => p.market_type));
  if (winning(tp, MIN_SPLIT_WINS) && [...tpMarkets].every((m) => s.markets.includes(m))) stats.push({ id: 'top', record: record(tp), units: tp.units, label: 'Top Plays', sub: 'our highest-confidence tier', score: tp.w - tp.l + 0.5 });
  if (s.markets.includes('total')) {
    if (winning(s.overs, MIN_SPLIT_WINS) && s.unders.w + s.unders.l > 0) stats.push({ id: 'over', record: record(s.overs), units: s.overs.units, label: 'Overs', score: s.overs.w - s.overs.l - 0.5 });
    if (winning(s.unders, MIN_SPLIT_WINS) && s.overs.w + s.overs.l > 0) stats.push({ id: 'under', record: record(s.unders), units: s.unders.units, label: 'Unders', score: s.unders.w - s.unders.l - 0.5 });
  }
  stats.sort((a, b) => b.score - a.score || b.units - a.units);
  const hero = stats[0];

  const shown = s.markets.flatMap((m) => s.byMarket[m].picks);
  const rowOf = (p) => {
    const away = teamFor(teams, p, 'away');
    const home = teamFor(teams, p, 'home');
    return {
      gameId: String(p.game_id), market: p.market_type, side: p.selection_side, tier: p.tier, won: p.status === 'won', push: p.status === 'push',
      pick: pickLabel(p, teams), away, home, awayScore: p.awayScore, homeScore: p.homeScore,
      total: p.awayScore != null && p.homeScore != null ? p.awayScore + p.homeScore : null,
      reason: reason(p, teams), margin: margin(p),
      // What the engine said before the game, beside how it finished.
      read: whyShort(p),
    };
  };
  const rows = shown.map(rowOf).sort((a, b) => Number(b.won) - Number(a.won) || b.margin - a.margin);
  const misses = rows.filter((r) => !r.won && !r.push).length;
  const spotlights = rows.filter((r) => r.won && r.margin > 0).slice(0, MAX_SPOTLIGHTS);
  const totalUnits = Math.round(s.markets.reduce((u, m) => u + s.byMarket[m].units, 0) * 10) / 10;

  return {
    version: 1,
    kind: 'called_it',
    sport,
    sportLabel: cfg.label,
    slateDate,
    days: span,
    fromDate: windowStart(slateDate, span),
    day: dayLabel(slateDate, span),
    // "Dec 8" reads as one night; a week reads as "this week".
    period: span === 1 ? dayLabel(slateDate, 1) : `the last ${span} days (${dayLabel(slateDate, span)})`,
    // 'night': the same-night post. Its headline sits two steps from the next morning's recap.
    variant,
    headline: headlineFor(sport, slateDate, variant === 'night' ? 2 : 0),
    subtitle: subtitleFor(cfg, slateDate, span, rows, variant),
    teamSheet: [],
    style,
    hero,
    stats,
    rows,
    misses,
    spotlights,
    totalUnits,
    link: `${SITE}${cfg.path}`,
    builtAt: new Date().toISOString(),
  };
}

/** A sport's stat line with the sport in it: "NBA overs", "recommended college hoops spreads". Pure. */
function sportedLabel(cfg, st) {
  const sport = /^[A-Z][a-z]/.test(cfg.label) ? cfg.label.charAt(0).toLowerCase() + cfg.label.slice(1) : cfg.label;
  if (st.id === 'top') return `${sport} Top Plays`;
  if (/^recommended /.test(st.label)) return `recommended ${sport} ${st.label.replace(/^recommended /, '')}`;
  return `${sport} ${st.label.toLowerCase()}`;
}

/**
 * One recap for every league: each sport is graded by its own rules
 * (buildDeck), the sports with a winning market are merged, and a sport with
 * none is left out, as a losing market is inside one sport. The lead line is
 * the single best record across the leagues; the misses of every shown
 * market stay on slide 2. `picksBySport` and `teamsBySport` are keyed by
 * sport. Returns the deck or { skip }.
 */
export function buildAllDeck({ slateDate, picksBySport, teamsBySport = {}, days = 1, style = null }) {
  const span = normalizeDays(days);
  const built = SPORT_KEYS.map((k) => buildDeck({ sport: k, slateDate, picks: picksBySport?.[k] ?? [], teams: teamsBySport[k] ?? new Map(), days: span, style }));
  // A league still being graded holds the whole recap back: the merged record must not change after it posts.
  if (built.some((d) => d.skip === 'not_graded_yet')) return { skip: 'not_graded_yet' };
  const decks = built.filter((d) => !d.skip);
  if (!decks.length) return { skip: built.every((d) => d.skip === 'no_picks') ? 'no_picks' : 'no_winning_market' };
  const cfg = ALL_SPORTS;
  const stats = decks.flatMap((d) => d.stats.map((st) => ({ ...st, sport: d.sport, label: sportedLabel(SPORTS[d.sport], st) })))
    .sort((a, b) => b.score - a.score || b.units - a.units);
  // The ticker under the hero shows each league once before any league twice.
  const hero = stats[0];
  const firsts = decks.filter((d) => d.sport !== hero.sport).map((d) => stats.find((st) => st.sport === d.sport)).filter(Boolean);
  const ordered = [hero, ...firsts, ...stats.filter((st) => st !== hero && !firsts.includes(st))];
  const rows = decks.flatMap((d) => d.rows.map((r) => ({ ...r, sport: d.sport, sportLabel: d.sportLabel })))
    .sort((a, b) => Number(b.won) - Number(a.won) || b.margin - a.margin);
  // One spotlight a league first, so the highlights are not all one sport.
  const wins = rows.filter((r) => r.won && r.margin > 0);
  const spot = [];
  for (const d of decks) { const r = wins.find((x) => x.sport === d.sport); if (r) spot.push(r); }
  const spotlights = [...spot, ...wins.filter((r) => !spot.includes(r))].slice(0, MAX_SPOTLIGHTS);
  return {
    version: 1,
    kind: 'called_it',
    sport: ALL_KEY,
    sportLabel: decks.length === 1 ? decks[0].sportLabel : cfg.label,
    sports: decks.map((d) => d.sport),
    slateDate,
    days: span,
    fromDate: windowStart(slateDate, span),
    day: dayLabel(slateDate, span),
    period: span === 1 ? dayLabel(slateDate, 1) : `the last ${span} days (${dayLabel(slateDate, span)})`,
    variant: null,
    headline: headlineFor(ALL_KEY, slateDate),
    subtitle: subtitleFor(cfg, slateDate, span, rows),
    teamSheet: [],
    style,
    hero,
    stats: ordered,
    rows,
    misses: decks.reduce((n, d) => n + d.misses, 0),
    spotlights,
    totalUnits: Math.round(decks.reduce((u, d) => u + d.totalUnits, 0) * 10) / 10,
    link: `${SITE}${cfg.path}`,
    builtAt: new Date().toISOString(),
  };
}

// ── Text ───────────────────────────────────────────────────────────────────

const statLine = (st) => `${st.record} on ${st.label} (${unitsText(st.units)})`;

/** An emoji that says what kind of win it was: unders run cold, overs hot. */
const STAT_EMOJI = { under: '🧊', over: '🔥', top: '⭐', total: '🎯', runline: '📐', moneyline: '💰' };
const statEmoji = (st) => STAT_EMOJI[st.id] ?? '📊';
function rowEmoji(r) {
  if (r.market === 'total') return r.side === 'over' ? '🔥' : '🧊';
  if (r.market === 'moneyline') return '💰';
  return /underdog/.test(r.reason) ? '🐶' : '🎯';
}
const tagOf = (s) => `#${String(s).normalize('NFKD').replace(/[^A-Za-z0-9]/g, '')}`;

/** "Called it again." from the deck's headline (older decks: "Called it."). */
export const headlineText = (deck) => (deck.headline ?? HEADLINES[0]).join(' ');

/** One line per highlighted team: record, standing, seed or rank, ATS. */
export function teamLine(t) {
  return [t.record, t.standing, t.seed, t.ats ? `${t.ats} ATS` : null].filter(Boolean).join(' · ');
}

/** "College hoops" reads lower-case inside a sentence; NBA and NFL stay as they are. */
const inlineLabel = (label) => (/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);

/**
 * The best verified record line, with the sport in it: "9-3 on NBA Top Plays
 * (+5.2u)", "14-5 on recommended college hoops totals (+8.1u)". The content
 * plan (Dec 14 2026) opens every receipts post with this. Pure.
 */
export function heroLine(deck, st = deck.hero) {
  // A merged recap's lines already name their sport.
  if (deck.sport === ALL_KEY) return `${st.record} on ${st.label} (${unitsText(st.units)})`;
  const sport = inlineLabel(deck.sportLabel);
  const label = st.id === 'top' ? `${sport} Top Plays`
    : /^recommended /.test(st.label) ? `recommended ${sport} ${st.label.replace(/^recommended /, '')}`
      : `${sport} ${st.label.toLowerCase()}`;
  return `${st.record} on ${label} (${unitsText(st.units)})`;
}

/** The window in words for the first line: "last night", "Dec 10–13", "this week". */
function windowWords(deck, cfg) {
  if (deck.variant === 'night') return cfg.noun === 'night' ? 'tonight' : 'today';
  const span = normalizeDays(deck.days);
  if (span === 1) return `on ${deck.day}`;
  return deck.day;
}

/** Hashtags stay at five or fewer (content plan): two sport tags, up to two teams, the brand. */
export const MAX_TAGS = 5;

export function buildCaption(deck) {
  const cfg = cfgFor(deck.sport);
  const lines = [];
  const span = normalizeDays(deck.days);
  const night = deck.variant === 'night';
  // First line: the record, never a generic opener.
  lines.push(`${statEmoji(deck.hero)} ${heroLine(deck)}, ${windowWords(deck, cfg)}.`);
  lines.push([`✅ ${headlineText(deck)}`, deck.subtitle].filter(Boolean).join(' '));
  const heroSub = deck.hero.id === 'top' ? 'Top Play is our highest-confidence tier. ' : '';
  lines.push(`${heroSub}${deck.misses ? `❌ The miss${deck.misses > 1 ? 'es come' : ' comes'} first, on slide 2.` : '❌ No misses in these markets. Slide 2 shows it.'} Every pick posted before ${cfg.start}, graded after the ${cfg.end}.`);
  const hl = deck.rows.filter((r) => r.won).slice(0, 3);
  if (hl.length) {
    lines.push(['🧾 Some favorites:', ...hl.map((r) => `${rowEmoji(r)} ${r.away.name} at ${r.home.name}, ${r.pick}: final ${r.awayScore}-${r.homeScore}. ${r.reason}${r.read ? ` Our read before the game: ${r.read.replace(/\.$/, '')}.` : ''}`)].join('\n'));
  }
  if (deck.stats.length > 1) {
    lines.push([`📊 ${night ? (cfg.noun === 'night' ? 'Tonight' : 'Today') : `The ${spanWord(cfg, span)}`} in numbers:`, ...deck.stats.slice(0, 6).map((st) => `${statEmoji(st)} ${statLine(st)}`)].join('\n'));
  }
  const sheet = (deck.teamSheet ?? []).filter((t) => teamLine(t));
  if (sheet.length) {
    lines.push(['📋 Where they stand:', ...sheet.map((t) => `${t.name}: ${teamLine(t)}`)].join('\n'));
  }
  // One CTA: receipts are the conversion post, so it is the free sign-up. One question.
  lines.push(`🔒 Locked before ${cfg.start}, graded in public, win or lose.\n👉 The next board is up. Sign up free at the link in bio 🔗`);
  lines.push('Which of these did you have? 👇');
  const teamTags = [...new Set(hl.flatMap((r) => [r.away.name, r.home.name]).filter(Boolean).map(tagOf))].slice(0, 2);
  const body = ensureResponsibleLine(lines.join('\n\n'));
  const leagueTags = deck.sport === ALL_KEY ? ['#SportsBetting', ...(deck.sports ?? []).map((k) => SPORTS[k].tags[0])] : cfg.tags.slice(0, 2);
  return `${body}\n\n${[...new Set([...leagueTags, ...(deck.sport === ALL_KEY ? [] : teamTags), '#MaximusSports'])].slice(0, MAX_TAGS).join(' ')}`;
}

/** The X post: under 250 characters as X counts them, with a tagged link. */
/** The age and help line on X: short, because the whole post has 250 characters. */
export const X_RESPONSIBLE = '21+ · Problem? 1-800-GAMBLER';

export function buildXText(deck) {
  const cfg = cfgFor(deck.sport);
  const span = normalizeDays(deck.days);
  const night = deck.variant === 'night';
  const campaign = night ? `night_${deck.sport}_${deck.slateDate.replace(/-/g, '')}` : `called_it_${deck.sport}_${deck.slateDate.replace(/-/g, '')}${span > 1 ? `_${span}d` : ''}`;
  const link = `${deck.link}?utm_source=x&utm_medium=social&utm_campaign=${campaign}`;
  const when = night ? (cfg.noun === 'night' ? 'tonight' : 'today') : span > 1 ? `last ${span} days` : deck.day;
  // The key number first (content plan), then the headline.
  const main = `${statEmoji(deck.hero)} ${heroLine(deck)}, ${when}`;
  const head = `✅ ${headlineText(deck)} ${cfg.emoji}`;
  const more = deck.stats.slice(1, 3).map((st) => `${statEmoji(st)} ${statLine(st)}`).join('\n');
  const best = deck.spotlights[0] ? `${rowEmoji(deck.spotlights[0])} ${deck.spotlights[0].pick}: ${deck.spotlights[0].reason}` : null;
  const proof = `🔒 Locked before ${cfg.start}, graded in public.`;
  const cta = `${night ? 'The record and the next board' : "Today's board"} 👇\n${link}`;
  const tags = cfg.tags.slice(0, 2).join(' ');
  const rg = X_RESPONSIBLE;
  // The help line stays as long as anything else does; hashtags and extra stats go first.
  const misses = deck.misses ? `❌ ${deck.misses} miss${deck.misses > 1 ? 'es' : ''}, shown in the slides.` : null;
  const options = [
    [main, head, more, best, misses, proof, cta, rg, tags],
    [main, head, more, best, misses, proof, cta, rg],
    [main, head, more, misses, proof, cta, rg],
    [main, head, best, misses, proof, cta, rg],
    [main, head, misses, proof, cta, rg],
    [main, head, cta, rg],
    [main, link],
  ];
  for (const o of options) {
    const text = o.filter(Boolean).join('\n');
    if (xLength(text) <= X_TEXT_TARGET) return text;
  }
  return `${main} ${link}`;
}

/** Hype words never go out, even in a recap. */
export function textProblems(caption, xText) {
  return [...findVoiceIssues(caption), ...findVoiceIssues(xText)];
}
