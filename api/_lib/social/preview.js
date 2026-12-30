/**
 * "Game preview": the marquee-game deep dive (content analysis, Dec 18 2026).
 *
 * One NFL game that stands alone in its window (Thursday, Sunday and Monday
 * night, a Saturday or holiday game), broken down from the same data the
 * game page shows: our projection against the market, each team's record
 * against the spread, unit grades, position groups, and conditions. On those
 * days it takes the daily hero slot in place of The Top 5.
 *
 * It reads one entry of the NFL board's `byGame` (api/_lib/nflPicksBuilder.js),
 * so every number is the one on the site when the post is made. A lean is
 * called a lean on every slide and in the caption: it is tracked and graded,
 * but it is not a recommended pick.
 *
 * Pure functions (choosePreviewGame, buildPreviewDeck, texts) are tested in
 * preview.test.js; the store does the I/O.
 */
import { ensureResponsibleLine } from '../../../src/features/contentStudio/voice.js';
import { SITE, SPORTS, X_RESPONSIBLE } from './calledIt.js';
import { CONVICTION } from './formats.js';
import { driverTag, testedLine, whyShort } from './why.js';
import { X_TEXT_TARGET, xLength } from './x.js';

/** A game this close to kickoff is not previewed: the post would land after it began. */
export const PREVIEW_LEAD_MS = 60 * 60_000;
/** Another game kicking off within this long means the game shares its window. */
export const WINDOW_MS = 100 * 60_000;
const MAX_TAGS = 5;

const TIER = { tier1: 'tier1', tier2: 'tier2', tier3: 'tier3', tracking: 'tier3' };
const UNIT_LABEL = { passOffense: 'Pass offense', rushOffense: 'Run offense', passProtection: 'Pass protection', passDefense: 'Pass defense', rushDefense: 'Run defense', passRush: 'Pass rush' };
/** Offense unit against the defense unit it meets. */
const UNIT_PAIRS = [['passOffense', 'passDefense'], ['rushOffense', 'rushDefense'], ['passProtection', 'passRush']];

const fmt = (iso, timeZone, opts) => new Intl.DateTimeFormat('en-US', { timeZone, ...opts }).format(new Date(iso));
const localDay = (iso, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const num = (v, d = 1) => { const n = Number(v); return Number.isFinite(n) ? (Math.round(n * 10 ** d) / 10 ** d).toString() : null; };
const signed = (v) => { const n = Number(v); return n > 0 ? `+${num(n)}` : n === 0 ? 'PK' : num(n); };
const cap = (s) => String(s ?? '').replace(/^./, (c) => c.toUpperCase());
/** "Detroit Lions" is "Lions" on a slide. */
const nick = (t) => String(t?.name ?? '').trim().split(/\s+/).pop() || t?.shortName || '';

/**
 * Today's games that stand alone in their window, the latest kickoff first
 * (the night game is the marquee one). `games` is the board's byGame. Pure.
 */
export function marqueeGames(games, date, now = new Date(), tz = 'America/Los_Angeles') {
  const all = (games ?? []).filter((g) => g?.startTime && g.awayTeam && g.homeTeam);
  const t = (g) => Date.parse(g.startTime);
  return all
    .filter((g) => localDay(g.startTime, tz) === date && t(g) - now.getTime() > PREVIEW_LEAD_MS)
    .filter((g) => !all.some((o) => o !== g && Math.abs(t(o) - t(g)) < WINDOW_MS))
    .sort((a, b) => t(b) - t(a));
}

/** The game to preview: the one asked for, else today's marquee game. Pure. */
export function choosePreviewGame(games, date, { gameId = null, now = new Date(), tz = 'America/Los_Angeles' } = {}) {
  if (gameId) return (games ?? []).find((g) => String(g.gameId) === String(gameId)) ?? null;
  return marqueeGames(games, date, now, tz)[0] ?? null;
}

/** What the window is called: the night games by name, anything else by its day. */
export function slotName(startTime) {
  const day = fmt(startTime, 'America/New_York', { weekday: 'long' });
  const hour = Number(fmt(startTime, 'America/New_York', { hour: 'numeric', hour12: false })) % 24;
  if (hour >= 19 && ['Thursday', 'Sunday', 'Monday'].includes(day)) return `${day} Night Football`;
  return hour >= 19 ? `${day} night` : `${day} showcase`;
}

function team(g, side, espn) {
  const t = side === 'home' ? g.homeTeam : g.awayTeam;
  const e = espn?.[side];
  return { name: nick(t), full: t.name, abbr: t.shortName ?? e?.abbr ?? '', color: e?.color ?? '#1d428a', logo: t.logo ?? e?.logo ?? null, record: t.record ?? null };
}

/** One market's call from the board's pick, in slide words. */
function callOf(pick, g, away, home) {
  if (!pick?.selection) return null;
  const tier = TIER[pick.tier] ?? 'tier3';
  const total = pick.market?.type === 'total';
  const side = pick.selection.side;
  const who = side === 'home' ? home : away;
  const line = Number(pick.market?.line);
  const call = total ? `${cap(side)} ${num(line)}` : `${who.name} ${signed(line)}`;
  const m = g.market ?? {};
  const p = g.projection ?? {};
  const fav = (margin) => (Number(margin) === 0 ? 'Pick\'em' : `${Number(margin) > 0 ? home.abbr : away.abbr} by ${num(Math.abs(margin))}`);
  const lineText = (spreadHome) => (Number(spreadHome) === 0 ? 'Pick\'em' : `${Number(spreadHome) < 0 ? home.abbr : away.abbr} ${num(-Math.abs(spreadHome))}`);
  return {
    market: total ? 'total' : 'spread',
    marketName: total ? 'Over/under' : 'Spread',
    call, tier, side,
    conviction: CONVICTION[tier],
    recommended: tier !== 'tier3',
    lean: tier === 'tier3',
    ours: total ? (p.total != null ? `${num(p.total)} points` : null) : (p.margin != null ? fav(p.margin) : null),
    line: total ? (m.total != null ? num(m.total) : null) : (m.spreadHome != null ? lineText(m.spreadHome) : null),
    winChance: tier !== 'tier3' && Number(pick.modelProb) > 0 ? Number(pick.modelProb) : null,
    price: pick.selection.priceLabel ?? null,
    // The engine's own words: its short read, what kind of pick it is, and how that kind of spot has done.
    why: whyShort(pick),
    tag: driverTag(pick),
    tested: testedLine(pick),
  };
}

/**
 * The game's early picks: a call made days ahead at the opening number when
 * our projection was 3 or more points from it. Its own designation, never a
 * recommended pick; it closes once the line has moved half a point our way.
 */
function earlyOf(g, away, home) {
  return (g.early ?? []).filter((e) => e?.label).map((e) => {
    const total = e.market === 'total';
    const open = Number(e.openLine);
    const now = Number(e.nowLine);
    const state = ['open', 'better', 'gone'].includes(e.state) ? e.state : 'open';
    return {
      market: total ? 'total' : 'spread',
      // A spread's stored line is the home team's.
      call: total ? `${cap(e.side)} ${num(open)}` : `${(e.side === 'home' ? home : away).name} ${signed(e.side === 'home' ? open : -open)}`,
      state,
      now: Number.isFinite(now) && now !== open ? (total ? num(now) : signed(e.side === 'home' ? now : -now)) : null,
      status: state === 'gone' ? 'the line has moved, so that number is gone' : state === 'better' ? 'a better number is out there now' : 'still at that number',
    };
  });
}

const rec = (r) => (r ? `${r.w}-${r.l}${(r.t ?? r.p) ? `-${r.t ?? r.p}` : ''}` : null);

function recordOf(a, t) {
  if (!a) return null;
  return {
    team: t, su: rec(a.su), ats: rec(a.ats),
    atsPct: Number.isFinite(a.atsPct) ? a.atsPct : null,
    avgCover: Number.isFinite(a.avgCover) ? a.avgCover : null,
    last5: String(a.last5 ?? '').slice(0, 5),
  };
}

/** The three unit meetings when `off` has the ball. */
function drive(units, offSide, off, def) {
  const o = units?.[offSide];
  const d = units?.[offSide === 'home' ? 'away' : 'home'];
  if (!o || !d) return null;
  const rows = UNIT_PAIRS.map(([ok, dk]) => (o[ok] && d[dk] ? {
    offLabel: UNIT_LABEL[ok], defLabel: UNIT_LABEL[dk],
    offGrade: Math.round(o[ok].grade), offRank: o[ok].rank ?? null,
    defGrade: Math.round(d[dk].grade), defRank: d[dk].rank ?? null,
    gap: Math.round(o[ok].grade - d[dk].grade),
  } : null)).filter(Boolean);
  return rows.length ? { off, def, rows } : null;
}

/**
 * The deck from one game of the NFL board, or { skip }. `espn` is that
 * game's entry from loadTeams (team colours); the board carries the rest.
 */
export function buildPreviewDeck({ game: g, espn = null, date, style = null, now = new Date(), tz = 'America/Los_Angeles' }) {
  if (!g) return { skip: 'no_marquee_game' };
  const away = team(g, 'away', espn);
  const home = team(g, 'home', espn);
  const calls = [callOf(g.picks?.runline, g, away, home), callOf(g.picks?.total, g, away, home)].filter(Boolean);
  if (!calls.length) return { skip: 'no_call_yet' };
  const order = { tier1: 0, tier2: 1, tier3: 2 };
  const lead = [...calls].sort((a, b) => order[a.tier] - order[b.tier])[0];
  const p = g.projection ?? {};
  const homeWin = Number(p.homeWinProb);
  const winner = Number.isFinite(homeWin) ? (homeWin >= 0.5 ? { team: home, prob: homeWin } : { team: away, prob: 1 - homeWin }) : null;
  const byAbbr = (abbr) => (abbr === home.abbr ? home : away);
  const u = g.units ?? {};
  const mm = (u.mismatches ?? [])[0];
  const qb = (side) => {
    const q = g.quarterbacks?.[side];
    if (!q?.starter) return null;
    const changed = Boolean(q.changed) && q.primary?.name && q.primary.name !== q.starter;
    return { name: q.starter, changed: Boolean(changed), uncertain: Boolean(q.uncertain), inFor: changed ? q.primary.name : null, note: q.uncertain ? (q.reason ?? null) : null };
  };
  const quarterbacks = { away: qb('away'), home: qb('home') };
  // The talent grades are for the season's main quarterback, so a team starting someone else loses its quarterback row.
  const otherQb = new Set(['away', 'home'].filter((sd) => quarterbacks[sd]?.changed).map((sd) => (sd === 'home' ? home.abbr : away.abbr)));
  const talent = g.talent?.matchups?.length ? {
    rows: [...g.talent.matchups].filter((m) => !(m.offense === 'quarterback' && otherQb.has(m.offenseTeam))).sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge)).slice(0, 5).map((m) => ({
      off: byAbbr(m.offenseTeam).name, def: byAbbr(m.defenseTeam).name, offAbbr: m.offenseTeam, defAbbr: m.defenseTeam,
      offense: m.offense, defense: m.defense, offGrade: num(m.offenseGrade), defGrade: num(m.defenseGrade),
      edge: Number(m.edge), favours: m.favours ? byAbbr(m.favours).name : null,
    })),
    overall: g.talent.overall ? { home: num(g.talent.overall.home), away: num(g.talent.overall.away) } : null,
    leansTo: g.talent.leansTo ? byAbbr(g.talent.leansTo).name : null,
  } : null;
  const inj = (side) => { const i = g.injuries?.[side]; return i && g.injuries?.ok !== false ? { out: i.out ?? 0, questionable: (i.questionable ?? 0) + (i.doubtful ?? 0), ir: i.ir ?? 0 } : null; };
  const env = g.environment ?? {};
  const weather = env.indoor ? null : [env.temp != null ? `${Math.round(env.temp)}°F` : null, env.wind != null ? `wind ${Math.round(env.wind)} mph` : null].filter(Boolean).join(', ') || null;
  const day = localDay(g.startTime, tz);
  return {
    version: 1,
    kind: 'preview',
    sport: 'nfl',
    sportLabel: SPORTS.nfl.label,
    slateDate: date ?? day,
    gameId: String(g.gameId),
    week: g.week ?? null,
    name: `${away.name} at ${home.name}`,
    headline: ['Game', 'preview.'],
    slot: slotName(g.startTime),
    when: day === localDay(now.toISOString(), tz) ? (Number(fmt(g.startTime, tz, { hour: 'numeric', hour12: false })) % 24 >= 16 ? 'Tonight' : 'Today') : fmt(g.startTime, tz, { weekday: 'long' }),
    tipAt: g.startTime,
    tipEt: `${fmt(g.startTime, 'America/New_York', { hour: 'numeric', minute: '2-digit' })} ET`,
    network: g.network ?? null,
    away, home, style,
    calls, lead,
    early: earlyOf(g, away, home),
    allLeans: calls.every((c) => c.lean),
    locked: g.card?.phase === 'locked' ? (g.card.lockLabel ?? null) : null,
    projection: p.homePoints != null && p.awayPoints != null ? { home: num(p.homePoints), away: num(p.awayPoints) } : null,
    winner,
    books: g.market?.books ?? null,
    records: [recordOf(g.ats?.away, away), recordOf(g.ats?.home, home)].filter(Boolean),
    drives: [drive(u, 'away', away, home), drive(u, 'home', home, away)].filter(Boolean),
    mismatch: mm ? { off: byAbbr(mm.offenseTeam).name, def: byAbbr(mm.defenseTeam).name, offLabel: UNIT_LABEL[mm.offense] ?? mm.offense, defLabel: UNIT_LABEL[mm.defense] ?? mm.defense, offGrade: Math.round(mm.offenseGrade), defGrade: Math.round(mm.defenseGrade), favours: mm.gap < 0 ? byAbbr(mm.defenseTeam).name : byAbbr(mm.offenseTeam).name } : null,
    talent,
    context: {
      venue: env.venue ?? null, indoor: Boolean(env.indoor), label: env.label ?? null, weather,
      quarterbacks,
      injuries: { away: inj('away'), home: inj('home') },
      coaches: g.coaches ?? null,
      notes: [...['away', 'home'].map((sd) => (quarterbacks[sd]?.changed ? `${quarterbacks[sd].name} starts at quarterback for the ${sd === 'home' ? home.name : away.name} in place of ${quarterbacks[sd].inFor}${quarterbacks[sd].note ? ` (${quarterbacks[sd].note})` : ''}.` : quarterbacks[sd]?.note ? `${quarterbacks[sd].note}.` : null)), ...(g.situations ?? []).map((s) => s.note)].filter(Boolean).slice(0, 3),
    },
    link: `${SITE}/nfl/games/${g.awayTeam.slug}-at-${g.homeTeam.slug}`,
    builtAt: now.toISOString(),
  };
}

const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const tagOf = (s) => `#${String(s).normalize('NFKD').replace(/[^A-Za-z0-9]/g, '')}`;
const callLine = (c) => `${c.call} (${c.lean ? 'lean' : c.conviction.label})`;
export const previewCampaign = (deck) => `preview_${deck.away.abbr}_${deck.home.abbr}_${deck.slateDate.replace(/-/g, '')}`.toLowerCase();

/**
 * Instagram caption: the call is the first line, then what is inside, how it
 * is locked and graded, one CTA (follow), one question, five tags at most.
 */
export function buildPreviewCaption(deck) {
  const lines = [];
  const both = deck.calls.map((c) => (deck.allLeans ? c.call : callLine(c))).join(' and ');
  lines.push(`🏈 ${deck.away.name} at ${deck.home.name}: ${deck.allLeans ? `our lean${deck.calls.length > 1 ? 's are' : ' is'}` : 'our call is'} ${both}.`);
  lines.push(`${deck.slot}, ${deck.tipEt}${deck.network ? ` on ${deck.network}` : ''}.${deck.projection ? ` We project ${deck.home.name} ${deck.projection.home}, ${deck.away.name} ${deck.projection.away}.` : ''}${deck.winner ? ` Most likely winner: ${deck.winner.team.name}, ${pct(deck.winner.prob)}.` : ''}`);
  const inside = ['our projection against the market', deck.records.length ? 'each team\'s record against the spread' : null, deck.drives.length ? 'unit grades with league ranks' : null, deck.talent ? 'position groups head to head' : null, 'conditions and injuries'].filter(Boolean);
  lines.push(`📊 Inside: ${inside.join(', ')}.`);
  if (deck.mismatch) lines.push(`🔎 The matchup to watch: ${deck.mismatch.def} ${deck.mismatch.defLabel.toLowerCase()} (${deck.mismatch.defGrade}) against ${deck.mismatch.off} ${deck.mismatch.offLabel.toLowerCase()} (${deck.mismatch.offGrade}).`);
  // A lean's reason is the projection, which the second line already gives.
  const told = deck.calls.filter((c) => c.recommended && c.why);
  if (told.length) lines.push(['🧠 Why:', ...told.map((c) => `${c.marketName}: ${c.why.replace(/^Lean: /, '').replace(/\.$/, '')}.`)].join('\n'));
  const proven = deck.calls.find((c) => c.recommended && c.tested);
  if (proven) lines.push(`📚 ${proven.tested}`);
  if (deck.early?.length) lines.push(['⏱ Early pick (a call at the opening number, tracked apart from recommended picks):', ...deck.early.map((e) => `${e.call}, ${e.status}.`)].join('\n'));
  lines.push(`🔒 ${deck.locked ? `Locked ${deck.locked}` : 'Locked before kickoff'} with its number, then graded in public, win or lose.${deck.calls.some((c) => c.lean) ? ' A lean is our projection\'s side. Against the closing line that has been a coin flip, so it is tracked and graded, not recommended.' : ''}`);
  lines.push('➕ Follow for the next game preview.');
  lines.push(`${deck.away.name} or ${deck.home.name}? 👇`);
  const body = ensureResponsibleLine(lines.join('\n\n'));
  const tags = ['#NFL', deck.slot.endsWith('Night Football') ? tagOf(deck.slot.replace(' Football', '')) : '#NFLPicks', tagOf(deck.away.name), tagOf(deck.home.name), '#MaximusSports'];
  return `${body}\n\n${[...new Set(tags)].slice(0, MAX_TAGS).join(' ')}`;
}

/** The X post: the call first, the projection, a tagged link to the game page. Under 250 characters as X counts them. */
export function buildPreviewXText(deck) {
  const link = `${deck.link}?utm_source=x&utm_medium=social&utm_campaign=${previewCampaign(deck)}`;
  const main = `🏈 ${deck.away.name} at ${deck.home.name}: ${deck.allLeans ? `we lean ${deck.calls.map((c) => c.call).join(' and ')}` : deck.calls.map(callLine).join(', ')}`;
  const when = `${deck.slot}, ${deck.tipEt}`;
  const proj = deck.projection ? `We project ${deck.home.abbr} ${deck.projection.home}, ${deck.away.abbr} ${deck.projection.away}` : null;
  const locked = '🔒 Locked before kickoff, graded in public.';
  const cta = `Full breakdown 👇\n${link}`;
  const options = [
    [main, when, proj, locked, cta, X_RESPONSIBLE],
    [main, when, proj, cta, X_RESPONSIBLE],
    [main, proj, cta, X_RESPONSIBLE],
    [main, cta, X_RESPONSIBLE],
    [main, link],
  ];
  for (const o of options) {
    const text = o.filter(Boolean).join('\n');
    if (xLength(text) <= X_TEXT_TARGET) return text;
  }
  return `${main} ${link}`;
}
