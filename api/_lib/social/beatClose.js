/**
 * "Beat the Close": the weekly proof post (content plan, Dec 14 2026).
 *
 * Every locked spread and total carries the line it locked at and, once the
 * game starts, the line the market closed at (picks.closing_line,
 * picks.clv_points: points better (+) or worse (-) than the close, saved by
 * each sport's settle job). Beating the closing line is the one result that
 * says something within weeks, not months, and nobody else posts it.
 *
 * The week is the 7 slates ending yesterday, across every sport, recommended
 * picks only (Top Play and tier 2). The ones that closed worse are shown too,
 * on their own slide. No post when there are too few picks or when more
 * closed worse than better.
 *
 * Pure functions (summarizeClose, buildBeatCloseDeck, captions) are tested in
 * beatClose.test.js; loadClosePicks does the I/O.
 */
import { ensureResponsibleLine } from '../../../src/features/contentStudio/voice.js';
import { SITE, SPORTS, dedupe, pickLabel, windowStart } from './calledIt.js';
import { X_RESPONSIBLE } from './calledIt.js';
import { X_TEXT_TARGET, xLength } from './x.js';

export const CLOSE_TIERS = ['tier1', 'tier2'];
export const CLOSE_MARKETS = ['runline', 'total'];
/** Fewer than this many closed picks in the week: no post. */
export const MIN_CLOSE_PICKS = 6;
export const CLOSE_DAYS = 7;
const MAX_TAGS = 5;

const r1 = (v) => Math.round(v * 10) / 10;
const pts = (v) => {
  const a = Math.abs(v);
  return `${a % 1 ? a.toFixed(1) : a} pt${a === 1 ? '' : 's'}`;
};
const signedPts = (v) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${pts(v).replace(/ pts?$/, '')}`;

/** Recommended spreads and totals over the week with a closing line, one per game and market. */
export async function loadClosePicks(db, slateDate, days = CLOSE_DAYS) {
  const { data, error } = await db
    .from('picks')
    .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, book, closing_line, clv_points, away_team_slug, home_team_slug, start_time, bet_score, locked_at, created_at, pick_results(status, final_away_score, final_home_score, units)')
    .gte('slate_date', windowStart(slateDate, days))
    .lte('slate_date', slateDate)
    .in('sport', Object.keys(SPORTS))
    .in('tier', CLOSE_TIERS)
    .in('market_type', CLOSE_MARKETS)
    .not('locked_at', 'is', null)
    .limit(3000);
  if (error) throw new Error(`picks query failed: ${error.message}`);
  const flat = (data ?? []).map((p) => {
    const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
    return { ...p, pick_results: undefined, status: r?.status ?? 'pending', awayScore: r?.final_away_score ?? null, homeScore: r?.final_home_score ?? null };
  });
  // dedupe keys on game and market; sports never share a game id, but keep them apart anyway.
  const bySport = Object.keys(SPORTS).flatMap((s) => dedupe(flat.filter((p) => p.sport === s)));
  return bySport.filter((p) => p.clv_points != null && Number.isFinite(Number(p.clv_points)) && p.closing_line != null);
}

const tallyClose = (rows) => {
  const beat = rows.filter((r) => r.clv > 0).length;
  const worse = rows.filter((r) => r.clv < 0).length;
  const avg = rows.length ? r1(rows.reduce((s, r) => s + r.clv, 0) / rows.length) : 0;
  return { n: rows.length, beat, same: rows.length - beat - worse, worse, avg };
};

const signed = (v) => { const n = Number(v); return n === 0 ? 'PK' : n > 0 ? `+${n}` : `${n}`; };

/** "Closed 152.5", "Closed +3": the closing number on the picked side. Pure. */
export function closeLabel(p) {
  const c = Number(p.closing_line);
  return p.market_type === 'total' ? `${c}` : signed(c);
}

/** One row per pick, sorted best first. Pure. */
export function closeRows(picks, teamsBySport = {}) {
  return picks.map((p) => {
    const teams = teamsBySport[p.sport] ?? new Map();
    const t = teams.get?.(String(p.game_id));
    const fallback = (side) => ({ name: String((side === 'home' ? p.home_team_slug : p.away_team_slug) || '').replace(/^ncaa-\d+$/, '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ').trim() || (side === 'home' ? 'Home' : 'Away'), abbr: '', color: '#1d428a', logo: null });
    return {
      id: p.id, sport: p.sport, sportLabel: SPORTS[p.sport]?.label ?? p.sport, market: p.market_type, side: p.selection_side, tier: p.tier,
      pick: pickLabel(p, teams), locked: p.market_type === 'total' ? `${Number(p.line_value)}` : signed(p.line_value), closed: closeLabel(p),
      clv: Number(p.clv_points), away: t?.away ?? fallback('away'), home: t?.home ?? fallback('home'),
      lockedAt: p.locked_at, status: p.status,
    };
  }).sort((a, b) => b.clv - a.clv);
}

/** The week in numbers: overall, by sport and by market, plus the bar. Pure. */
export function summarizeClose(rows) {
  const all = tallyClose(rows);
  const bySport = Object.keys(SPORTS).map((s) => ({ sport: s, label: SPORTS[s].label, ...tallyClose(rows.filter((r) => r.sport === s)) })).filter((x) => x.n > 0);
  const byMarket = CLOSE_MARKETS.map((m) => ({ market: m, label: m === 'total' ? 'Totals' : 'Spreads', ...tallyClose(rows.filter((r) => r.market === m)) })).filter((x) => x.n > 0);
  let skip = null;
  if (all.n < MIN_CLOSE_PICKS) skip = 'too_few_closed';
  else if (all.beat <= all.worse || all.avg <= 0) skip = 'did_not_beat_close';
  return { all, bySport, byMarket, skip };
}

const md = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${iso}T12:00:00Z`));

/**
 * The deck, or { skip } when the week does not clear the bar. `slateDate` is
 * the last slate (yesterday when the job runs).
 */
export function buildBeatCloseDeck({ slateDate, picks, teamsBySport = {}, style = null, now = new Date() }) {
  if (!picks?.length) return { skip: 'no_picks' };
  const rows = closeRows(picks, teamsBySport);
  const s = summarizeClose(rows);
  if (s.skip) return { skip: s.skip };
  const from = windowStart(slateDate, CLOSE_DAYS);
  const sameMonth = from.slice(5, 7) === slateDate.slice(5, 7);
  const share = Math.round((s.all.beat / s.all.n) * 100);
  return {
    version: 1,
    kind: 'beat_close',
    // Drawn with the court and the NBA mark unless one sport had them all.
    sport: s.bySport.length === 1 ? s.bySport[0].sport : 'nba',
    sportLabel: s.bySport.length === 1 ? s.bySport[0].label : 'All sports',
    slateDate,
    fromDate: from,
    day: `${md(from)}–${sameMonth ? Number(slateDate.slice(8)) : md(slateDate)}`,
    headline: ['Beat the', 'close.'],
    style,
    stats: s,
    share,
    best: rows.filter((r) => r.clv > 0).slice(0, 6),
    short: rows.filter((r) => r.clv < 0).sort((a, b) => a.clv - b.clv).slice(0, 6),
    rows: rows.slice(0, 6),
    link: `${SITE}/record`,
    builtAt: now.toISOString(),
  };
}

/** "31 of 40 recommended picks beat the closing line (+1.2 pts a pick)". Pure. */
export const closeHeadline = (deck) => `${deck.stats.all.beat} of ${deck.stats.all.n} recommended picks beat the closing line`;

const tagOf = (s) => `#${String(s).normalize('NFKD').replace(/[^A-Za-z0-9]/g, '')}`;

/**
 * Instagram caption: the number first, CLV in plain English, the misses
 * named, one save prompt (a bookmark post), one question, five tags at most.
 */
export function buildBeatCloseCaption(deck) {
  const { all, bySport } = deck.stats;
  const lines = [];
  lines.push(`📉 ${closeHeadline(deck)}, ${deck.day}. Average: ${signedPts(all.avg)} pts a pick.`);
  lines.push('What that means: every pick is locked with its line, price and time before the start. When the market closes on a worse number than the one we locked, we had the better number before the market moved. Over a season, that is the clearest sign of being ahead of the market, win or lose on the night.');
  if (bySport.length > 1) lines.push(['📊 By sport:', ...bySport.map((x) => `${SPORTS[x.sport].emoji} ${x.label}: ${x.beat} of ${x.n} beat the close (${signedPts(x.avg)} avg)`)].join('\n'));
  if (deck.best.length) lines.push(['✅ Best of the week:', ...deck.best.slice(0, 3).map((r) => `${r.pick} (${r.away.name} at ${r.home.name}): closed ${r.closed}, ${signedPts(r.clv)} pts`)].join('\n'));
  lines.push(all.worse
    ? `❌ ${all.worse} closed on a worse number${all.same ? ` and ${all.same} closed right where we locked` : ''}. They are on the slides too.`
    : `${all.same ? `➖ ${all.same} closed right where we locked. ` : ''}None closed on a worse number this week.`);
  lines.push('Locked line vs the market\'s closing consensus, spreads and totals. Beating the close is not a win by itself: the scoreboard still decides each bet, and every result is on our public record.');
  lines.push('💾 Save this and check it against next week\'s.');
  lines.push('Do you track your own closing line value? 👇');
  const body = ensureResponsibleLine(lines.join('\n\n'));
  const tags = ['#SportsBetting', '#CLV', ...bySport.slice(0, 2).map((x) => SPORTS[x.sport].tags[0]), '#MaximusSports'];
  return `${body}\n\n${[...new Set(tags.map(tagOf))].slice(0, MAX_TAGS).join(' ')}`;
}

/** The X post: the number first, under 250 characters as X counts them, with a tagged link. */
export function buildBeatCloseXText(deck) {
  const { all, bySport } = deck.stats;
  const link = `${deck.link}?utm_source=x&utm_medium=social&utm_campaign=beat_the_close_${deck.slateDate.replace(/-/g, '')}`;
  const main = `📉 ${closeHeadline(deck)} this week (${signedPts(all.avg)} pts avg).`;
  const what = 'Locked before the start, then the market moved our way.';
  const short = { nba: 'NBA', ncaam: 'CBB', nfl: 'NFL' };
  const sports = bySport.length > 1 ? bySport.map((x) => `${short[x.sport] ?? x.label} ${x.beat}/${x.n}`).join(' · ') : null;
  const misses = all.worse ? `❌ ${all.worse} closed worse. Shown too.` : null;
  const options = [
    [main, what, sports, misses, link, X_RESPONSIBLE, '#SportsBetting #CLV'],
    [main, what, sports, misses, link, X_RESPONSIBLE],
    [main, sports, misses, link, X_RESPONSIBLE],
    [main, misses, link, X_RESPONSIBLE],
    [main, link],
  ];
  for (const o of options) {
    const text = o.filter(Boolean).join('\n');
    if (xLength(text) <= X_TEXT_TARGET) return text;
  }
  return `${main} ${link}`;
}

export { pts, signedPts };
