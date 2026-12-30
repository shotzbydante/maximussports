/**
 * The queue's other formats, beside the morning "Called It" recap:
 *
 *   tease      "Tonight's top play is locked": the highest-rated recommended
 *              pick, spelled out (side, number, conviction), with our call on
 *              the game's other market beside it (a lean is labelled a lean),
 *              our win chance beside what the price implies, and the time and
 *              price it locked at. Since Dec 2026 the engines pick the most
 *              likely outcome, not a price gap between books, so the tease
 *              never says the price "beats fair value".
 *   night      the same-night result. Picks are graded here from ESPN's final
 *              scores (the settle cron runs hours later), then go through the
 *              same bar as the morning recap: only winning markets are shown.
 *
 * Pure functions (chooseTease, buildTeaseDeck, texts, gradeLive) are tested in
 * formats.test.js; loadTonight does the I/O.
 */
import { ensureResponsibleLine } from '../../../src/features/contentStudio/voice.js';
import { MIN_SPLIT_WINS, MIN_WINS, SITE, SPORTS, X_RESPONSIBLE, dedupe, record, summarize, teamFor, unitsText, winning } from './calledIt.js';
import { breakEven, driverTag, whyLines } from './why.js';
import { X_TEXT_TARGET, xLength } from './x.js';

/** Only recommended picks are teased: Top Play first, then tier 2. */
export const TEASE_TIERS = ['tier1', 'tier2'];
/** A game this close to starting is not teased: the post would land after tip-off. */
export const TEASE_LEAD_MS = 20 * 60_000;

const MARKET_WORD = { total: 'total', runline: 'spread', moneyline: 'moneyline' };

/** How strongly we hold a call, by tier. The words are the same ones the board uses. */
export const CONVICTION = {
  tier1: { label: 'Top Play', word: 'Highest conviction', bars: 3 },
  tier2: { label: 'Recommended', word: 'Strong conviction', bars: 2 },
  tier3: { label: 'Lean', word: 'Low conviction', bars: 1 },
};
/** Markets the tease spells out a call for, in order. */
export const CALL_MARKETS = ['runline', 'total'];
/** Every tier with a call worth showing beside the tease: the headline pick plus the other market's lean. */
export const CALL_TIERS = ['tier1', 'tier2', 'tier3'];

const signed = (v) => { const n = Number(v); return n === 0 ? 'PK' : n > 0 ? `+${n}` : `${n}`; };

/** "Under 155.5", "William & Mary +1.5". Pure. */
export function callLabel(pick, away, home) {
  if (pick.market_type === 'total') return `${pick.selection_side === 'over' ? 'Over' : 'Under'} ${Number(pick.line_value)}`;
  const team = pick.selection_side === 'home' ? home : away;
  if (pick.market_type === 'moneyline') return `${team.name} to win`;
  return `${team.name} ${signed(pick.line_value)}`;
}

/** The call for one market of the teased game, or { call: null } when we have none. Pure. */
export function gameCall(market, picks, away, home, teasedId) {
  const order = { tier1: 0, tier2: 1, tier3: 2 };
  const p = picks.filter((x) => x.market_type === market && CONVICTION[x.tier])
    .sort((a, b) => (order[a.tier] - order[b.tier]) || (Number(b.bet_score) - Number(a.bet_score)))[0];
  const marketName = MARKET_WORD[market] === 'spread' ? 'Spread' : MARKET_WORD[market] === 'total' ? 'Over/under' : 'Moneyline';
  if (!p) return { market, marketName, call: null };
  const win = Number(p.model_prob);
  const need = Number(p.implied_prob) > 0 ? Number(p.implied_prob) : breakEven(p.price_american);
  return {
    market, marketName, call: callLabel(p, away, home), tier: p.tier, ...CONVICTION[p.tier],
    winChance: win > 0 ? win : null,
    implied: need > 0 ? need : null,
    teased: p.id === teasedId,
  };
}
const MARKET_PLURAL = { total: 'totals', runline: 'spreads', moneyline: 'moneylines' };
const TIER_RANK = { tier1: 0, tier2: 1 };

const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const american = (n) => (Number(n) > 0 ? `+${Number(n)}` : `${Number(n)}`);
/** "College hoops" reads lower-case inside a sentence; NBA and NFL stay as they are. */
const inline = (cfg) => (/^[A-Z][a-z]/.test(cfg.label) ? cfg.label.charAt(0).toLowerCase() + cfg.label.slice(1) : cfg.label);
const tagOf = (s) => `#${String(s).normalize('NFKD').replace(/[^A-Za-z0-9]/g, '')}`;

/** Every pick on one slate, with the fields a tease needs. Ungraded picks included. */
export async function loadTonight(db, sport, slateDate, tiers = TEASE_TIERS) {
  const { data, error } = await db
    .from('picks')
    .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, away_team_slug, home_team_slug, start_time, bet_score, model_prob, implied_prob, raw_edge, book, locked_at, created_at, top_signals, rationale, payload, pick_results(status, final_away_score, final_home_score, units)')
    .eq('sport', sport)
    .eq('slate_date', slateDate)
    .in('tier', tiers)
    .limit(1000);
  if (error) throw new Error(`picks query failed: ${error.message}`);
  return dedupe((data ?? []).map((p) => {
    const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
    return { ...p, pick_results: undefined, status: r?.status ?? 'pending', awayScore: r?.final_away_score ?? null, homeScore: r?.final_home_score ?? null, units: r?.units == null ? null : Number(r.units) };
  }));
}

/**
 * The pick to tease: recommended, with a win chance, not started; Top Play
 * first, then the best score. The NBA engine stores no implied chance (its
 * picks come from a tested record, not a price gap), so the break-even is
 * read from the price. Pure.
 */
export function chooseTease(picks, now = new Date()) {
  const ok = picks.filter((p) => TEASE_TIERS.includes(p.tier)
    && p.status === 'pending'
    && Number(p.model_prob) > 0
    && Date.parse(p.start_time) - now.getTime() > TEASE_LEAD_MS);
  ok.sort((a, b) => (TIER_RANK[a.tier] - TIER_RANK[b.tier]) || (Number(b.bet_score) - Number(a.bet_score)) || (Date.parse(a.start_time) - Date.parse(b.start_time)));
  return ok[0] ?? null;
}

/**
 * Something already proven to stand beside the tease: last week's Top Play
 * record, else that market's record, and only when it is a winning one.
 */
export function teaseProof(weekPicks, market, cfg) {
  const s = summarize(weekPicks);
  if (winning(s.topPlay, MIN_SPLIT_WINS)) return { record: record(s.topPlay), units: s.topPlay.units, label: `${cfg.label} Top Plays`, span: 'last 7 days' };
  const t = s.byMarket[market];
  if (t && winning(t, MIN_WINS)) return { record: record(t), units: t.units, label: `recommended ${cfg.label} ${MARKET_PLURAL[market]}`, span: 'last 7 days' };
  return null;
}

const clockIn = (iso, timeZone, zone) => `${new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))} ${zone}`;

/** "4:31 PM PT", with the weekday when it locked on an earlier day than the game ("Sat 4:31 PM PT"). */
function lockedClock(lockedIso, tipIso) {
  const day = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  const t = clockIn(lockedIso, 'America/Los_Angeles', 'PT');
  if (!tipIso || day(lockedIso) === day(tipIso)) return t;
  return `${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' }).format(new Date(lockedIso))} ${t}`;
}

function booksIn(pick) {
  const m = /consensus of (\d+) books/i.exec([...(pick.top_signals ?? []), pick.rationale?.why ?? ''].join(' '));
  return m ? Number(m[1]) : null;
}

/** The team as the slides want it: ESPN's summary when it loaded, else what the pick carries. */
export function teaseTeam(pick, teams, side) {
  const fromEspn = teams?.get?.(String(pick.game_id))?.[side];
  if (fromEspn) return fromEspn;
  const t = pick.rationale?.teams?.[side];
  if (t?.name) return { id: null, name: t.name, full: t.name, abbr: t.abbrev ?? '', color: '#1d428a', logo: t.logo ?? null };
  return teamFor(null, pick, side);
}

/**
 * The tease deck. It names the game and the market, never the side, the
 * number or the book: those are what the board is for.
 */
export function buildTeaseDeck({ sport, slateDate, pick, gamePicks = null, teams = new Map(), proof = null, style = null, now = new Date() }) {
  const cfg = SPORTS[sport];
  if (!cfg) return { skip: 'unknown_sport' };
  if (!pick) return { skip: 'no_recommended_pick' };
  const away = teaseTeam(pick, teams, 'away');
  const home = teaseTeam(pick, teams, 'home');
  const win = Number(pick.model_prob);
  const need = Number(pick.implied_prob) > 0 ? Number(pick.implied_prob) : breakEven(pick.price_american);
  const fair = Number(pick.payload?.fair?.priceAmerican);
  // "Tonight" for a game from 4 PM Pacific on; an afternoon game is "today".
  const same = (gamePicks ?? [pick]).filter((p) => String(p.game_id) === String(pick.game_id));
  if (!same.some((p) => p.id === pick.id)) same.push(pick);
  const calls = CALL_MARKETS.map((m) => gameCall(m, same, away, home, pick.id));
  if (!CALL_MARKETS.includes(pick.market_type)) calls.unshift(gameCall(pick.market_type, same, away, home, pick.id));
  const hourPt = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date(pick.start_time)));
  return {
    version: 1,
    kind: 'tease',
    sport,
    sportLabel: cfg.label,
    slateDate,
    day: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${slateDate}T12:00:00Z`)),
    when: hourPt >= 16 ? 'Tonight' : 'Today',
    style,
    pickId: pick.id,
    gameId: String(pick.game_id),
    tier: pick.tier,
    topPlay: pick.tier === 'tier1',
    market: pick.market_type,
    marketWord: MARKET_WORD[pick.market_type] ?? 'pick',
    call: callLabel(pick, away, home),
    conviction: CONVICTION[pick.tier],
    calls,
    away,
    home,
    // slides and logos read rows; a tease has the one game.
    rows: [{ away, home }],
    tipAt: pick.start_time,
    tipEt: clockIn(pick.start_time, 'America/New_York', 'ET'),
    lockedAt: pick.locked_at ?? pick.created_at ?? now.toISOString(),
    lockedPt: lockedClock(pick.locked_at ?? pick.created_at ?? now.toISOString(), pick.start_time),
    winChance: win,
    breakEven: need,
    edgePts: Math.round((win - need) * 1000) / 10,
    fairPrice: Number.isFinite(fair) ? fair : null,
    price: pick.price_american ?? null,
    books: booksIn(pick),
    // The engine's own read and how that kind of spot has done against the closing line.
    reasons: whyLines(pick, 2),
    tag: driverTag(pick),
    proof,
    link: `${SITE}${cfg.path}`,
    builtAt: now.toISOString(),
  };
}

const proofLine = (p) => `${p.record} on ${p.label}, ${p.span} (${unitsText(p.units)})`;

const MAX_TAGS = 5;

/**
 * Instagram caption (content plan, Dec 14 2026): the call is the first line,
 * then our win chance beside what the price implies, then the time and price
 * it locked at. One CTA (follow: a preview is a growth post), one question,
 * five tags at most.
 */
export function buildTeaseCaption(deck) {
  const cfg = SPORTS[deck.sport];
  const lines = [];
  lines.push(`🎯 ${deck.call}: ${deck.when.toLowerCase()}'s ${deck.topPlay ? 'Top Play' : 'top recommended play'} in ${inline(cfg)}.`);
  lines.push(`${cfg.emoji} ${deck.away.name} at ${deck.home.name}, ${deck.tipEt}. ${deck.conviction.label}: ${deck.conviction.word.toLowerCase()}.`);
  const reads = deck.calls.map((c) => c.call
    ? `${c.teased ? '🎯' : '📐'} ${c.marketName}: ${c.call} · ${c.label}${c.winChance ? `, ${pct(c.winChance)} win chance` : ''}`
    : `➖ ${c.marketName}: no call today`);
  lines.push(['Our read on both markets:', ...reads].join('\n'));
  lines.push([`📈 Our win chance: ${pct(deck.winChance)}`, `⚖️ What ${deck.price != null ? american(deck.price) : 'the price'} implies: ${pct(deck.breakEven)}`].join('\n'));
  if (deck.reasons?.length) lines.push(`🧠 Why: ${deck.reasons.join(' ')}`);
  lines.push(`🔒 Locked at ${deck.lockedPt}${deck.price != null ? ` at ${american(deck.price)}` : ''}. Graded in public after the ${cfg.end}, win or lose.`);
  if (deck.proof) lines.push(`🧾 ${proofLine(deck.proof)}.`);
  lines.push('➕ Follow for the next call. Lean, recommended or Top Play, every one is labelled and graded.');
  lines.push('Who you got? 👇');
  const body = ensureResponsibleLine(lines.join('\n\n'));
  const teamTags = [deck.away.name, deck.home.name].filter(Boolean).map(tagOf);
  return `${body}\n\n${[...cfg.tags.slice(0, 2), ...teamTags, '#MaximusSports'].slice(0, MAX_TAGS).join(' ')}`;
}

/** The X post: the call first, under 250 characters as X counts them, with a tagged link to the board. */
export function buildTeaseXText(deck) {
  const cfg = SPORTS[deck.sport];
  const link = `${deck.link}?utm_source=x&utm_medium=social&utm_campaign=tease_${deck.sport}_${deck.slateDate.replace(/-/g, '')}`;
  const main = `🎯 ${deck.call} · ${deck.when}'s ${deck.topPlay ? `${inline(cfg)} Top Play` : `top ${inline(cfg)} play`}`;
  const game = `${cfg.emoji} ${deck.away.name} at ${deck.home.name}, ${deck.tipEt}`;
  const odds = `📈 ${pct(deck.winChance)} win chance · the price implies ${pct(deck.breakEven)}`;
  const other = deck.calls.find((c) => !c.teased);
  const second = other?.call ? `📐 ${other.marketName}: ${other.call} · ${other.label}` : null;
  const locked = `🔒 Locked ${deck.lockedPt}${deck.price != null ? ` at ${american(deck.price)}` : ''}`;
  const cta = `The board 👇\n${link}`;
  const tags = cfg.tags.slice(0, 2).join(' ');
  const options = [
    [main, game, odds, second, locked, cta, X_RESPONSIBLE, tags],
    [main, game, odds, second, locked, cta, X_RESPONSIBLE],
    [main, game, odds, locked, cta, X_RESPONSIBLE],
    [main, game, odds, cta, X_RESPONSIBLE],
    [main, game, cta, X_RESPONSIBLE],
    [main, link],
  ];
  for (const o of options) {
    const text = o.filter(Boolean).join('\n');
    if (xLength(text) <= X_TEXT_TARGET) return text;
  }
  return `${main} ${link}`;
}

// ── Same-night grading ─────────────────────────────────────────────────────

/** Units won on one unit at an American price. */
export function winUnits(price) {
  const p = Number(price);
  if (!Number.isFinite(p) || p === 0) return 0.91;
  return Math.round((p > 0 ? p / 100 : 100 / Math.abs(p)) * 100) / 100;
}

/**
 * Grades one pick from a final score, as the settle cron will: spreads and
 * totals against the locked number, a tie on the number is a push. Returns
 * the pick with status, scores and units filled in. Pure.
 */
export function gradeLive(pick, final) {
  if (!final?.completed || final.awayScore == null || final.homeScore == null) return pick;
  const a = final.awayScore;
  const h = final.homeScore;
  const line = Number(pick.line_value);
  let diff;
  if (pick.market_type === 'total') {
    if (!Number.isFinite(line)) return pick;
    diff = pick.selection_side === 'over' ? a + h - line : line - (a + h);
  } else {
    const mine = pick.selection_side === 'home' ? h - a : a - h;
    if (pick.market_type === 'moneyline') diff = mine;
    else if (Number.isFinite(line)) diff = mine + line;
    else return pick;
  }
  const status = diff > 0 ? 'won' : diff < 0 ? 'lost' : 'push';
  return { ...pick, status, awayScore: a, homeScore: h, units: status === 'won' ? winUnits(pick.price_american) : status === 'lost' ? -1 : 0 };
}

/**
 * Tonight's picks with every finished game graded. `waiting` counts picks
 * whose game is not final yet: the post waits for all of them.
 */
export function gradeSlate(picks, teams) {
  let waiting = 0;
  const graded = picks.map((p) => {
    if (['won', 'lost', 'push', 'void', 'cancelled'].includes(p.status)) return p;
    const g = gradeLive(p, teams?.get?.(String(p.game_id))?.final);
    if (g.status === 'pending') waiting++;
    return g;
  });
  return { picks: graded, waiting };
}

/** True once the last game on the slate has had time to finish, so ESPN is only asked late in the night. */
export function slateCouldBeFinal(picks, now = new Date(), gameMs = 2.25 * 3_600_000) {
  if (!picks.length) return false;
  const last = Math.max(...picks.map((p) => Date.parse(p.start_time) || 0));
  return last > 0 && now.getTime() - last > gameMs;
}
