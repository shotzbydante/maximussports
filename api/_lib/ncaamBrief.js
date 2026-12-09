/**
 * The NCAAM brief: what is on today, where our picks stand, and what the
 * numbers say. The same three layers as the NFL and NBA briefs.
 *
 *   buildNcaamBriefData()    every fact the brief may use, worked out here
 *                            so the writer never does arithmetic
 *   buildNcaamEngineBrief()  a complete brief written from those facts with
 *                            no language model: the floor, and what a
 *                            preview build or a failed model call shows
 *   ncaamBriefPrompt() / parseNcaamBrief()
 *                            Claude rewrites it in Maximus's voice. The
 *                            reply is checked against the data and thrown
 *                            away if it names a game that is not on the slate.
 *
 * The brief is structured: { headline, dek, now[], next[], numbers[], take, also }.
 * `now` and `next` items carry a gameId, so the page draws the logos, the
 * tip time and the live score itself.
 *
 * Only featured games are written about (a ranked team, or a team the app
 * covers): a Saturday has 150 games and the brief has room for nine.
 */

import { recommendedPicks, leadCalls, ncaamLiveStatus, score } from '../../src/features/ncaam/picks/pickHelpers.js';
import { isFigure, dropMatchupLabel } from './nbaBrief.js';
import { fixPositiveOdds } from './oddsText.js';

export const NCAAM_BRIEF_LIMITS = Object.freeze({ headline: 64, dek: 160, item: 180, take: 250, also: 300, value: 9, label: 80, now: 4, next: 4, numbers: 3 });

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const odds = (v) => (isNum(v) ? (v > 0 ? `+${v}` : `${v}`) : null);
const line = (v) => (isNum(v) ? (v > 0 ? `+${v}` : v === 0 ? 'PK' : `${v}`) : null);
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const count = (n) => WORDS[n] || String(n);
const plural = (n, word) => (n === 1 ? word : `${word}s`);

function et(iso, opts) {
  try { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', ...opts }); } catch { return ''; }
}
const tipText = (iso) => `${et(iso, { hour: 'numeric', minute: '2-digit' })} ET`;
/** "No. 13 Duke" for a ranked team, "Rider" otherwise. */
export const ranked = (t) => (t?.rank ? `No. ${t.rank} ${t.name}` : t?.name || '');

function spreadText(game) {
  const s = game.market?.pregameSpread;
  if (!isNum(s)) return null;
  if (s === 0) return 'pick’em';
  const fav = s < 0 ? game.teams.home : game.teams.away;
  return `${fav.name} ${line(-Math.abs(s))}`;
}

function stageOf(game) {
  const gs = game.gameState || {};
  if (/half/i.test(gs.periodLabel || '') && !/\d:\d\d/.test(gs.periodLabel || '')) return 'halftime';
  if (gs.period > 2) return 'overtime';
  return gs.period === 1 ? 'first half' : gs.period === 2 ? 'second half' : 'under way';
}

/** A call on a game as the brief states it. A lean says it is one. */
function pickFact(p) {
  const price = p.lock?.price ?? p.market?.priceAmerican;
  const book = p.lock?.book || p.book?.title || null;
  return {
    call: p.selection?.label,
    market: p.market?.type === 'runline' ? 'spread' : p.market?.type,
    strength: p.pickRole === 'hero' ? 'recommended pick' : 'lean (lower conviction; tracked and graded)',
    conviction: score(p),
    ...(isNum(price) ? { price: odds(price) } : {}),
    ...(book ? { book } : {}),
    ...(p.pickRole === 'hero' && p.displayMetrics?.hitProbabilityValue ? { winChance: p.displayMetrics.hitProbabilityValue } : {}),
    why: p.why || '',
  };
}

const withoutClock = (text) => String(text || '').replace(/\s+at\s+[^.]*?(?=[.,])/, '').replace(/\s+so far/, '');

/**
 * @param {object} args
 * @param {Array}  args.games       today's slate
 * @param {object} [args.board]     the picks board
 * @param {object} [args.champOdds] title odds keyed by team slug
 * @param {Array}  [args.rankings]  AP Top 25 [{ teamName, rank, recordSummary }]
 * @param {Array}  [args.headlines]
 */
export function buildNcaamBriefData({ games = [], board = null, champOdds = {}, rankings = [], headlines = [], teamNames = {}, now = new Date() }) {
  const all = games;
  const featured = all.filter((g) => g.featured);
  const pool = featured.length > 0 ? featured : all;
  const calls = leadCalls(board, 9, { now: now.getTime() });
  const callByGame = new Map();
  for (const p of calls) if (!callByGame.has(String(p.gameId))) callByGame.set(String(p.gameId), p);
  const startedByGame = new Map();
  for (const p of board?.startedPicks || []) {
    const cur = startedByGame.get(String(p.gameId));
    if (!cur || (cur.role === 'lean' && p.role !== 'lean')) startedByGame.set(String(p.gameId), p);
  }
  // A game with a recommended pick is written about even when neither team is ranked.
  const heroGames = new Set(recommendedPicks(board).map((p) => String(p.gameId)));
  const inScope = (g) => pool.includes(g) || heroGames.has(String(g.gameId)) || startedByGame.get(String(g.gameId))?.role === 'pick';

  const base = (g) => ({
    gameId: String(g.gameId),
    away: ranked(g.teams.away),
    home: ranked(g.teams.home),
    ...(g.teams.away.record ? { awayRecord: g.teams.away.record } : {}),
    ...(g.teams.home.record ? { homeRecord: g.teams.home.record } : {}),
    ...(g.venue?.neutralSite ? { neutralSite: true } : {}),
    ...(g.note ? { event: g.note } : {}),
  });

  const standing = (g) => {
    const live = startedByGame.get(String(g.gameId));
    if (!live) return null;
    const s = ncaamLiveStatus(live, g);
    const words = g.status === 'final' ? withoutClock(s.text) : s.plain;
    return {
      call: live.label, strength: live.role === 'lean' ? 'lean' : 'recommended pick', verdict: s.verdict, standing: words,
      ...(live.book && isNum(live.price) ? { price: odds(live.price), book: live.book } : {}),
      ...(live.why ? { why: live.why } : {}),
    };
  };

  const byTip = (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime);
  const top = (g) => Math.min(g.teams.home.rank ?? 99, g.teams.away.rank ?? 99);
  const liveGames = all.filter((g) => g.status === 'live' && inScope(g)).sort((a, b) => top(a) - top(b)).map((g) => {
    const our = standing(g);
    return { ...base(g), stage: stageOf(g), ...(our ? { maximusCall: our } : {}) };
  });
  const gamesToCome = all.filter((g) => g.status === 'upcoming' && inScope(g)).sort(byTip).map((g) => {
    const p = callByGame.get(String(g.gameId));
    const ml = g.market?.moneyline || {};
    return {
      ...base(g),
      tip: tipText(g.startTime),
      ...(spreadText(g) ? { spread: spreadText(g) } : {}),
      ...(isNum(g.market?.pregameTotal) ? { total: g.market.pregameTotal } : {}),
      ...(isNum(ml.away) && isNum(ml.home) ? { moneyline: `${g.teams.away.name} ${odds(ml.away)}, ${g.teams.home.name} ${odds(ml.home)}` } : {}),
      ...(g.market?.booksCount ? { linesFrom: `consensus of ${g.market.booksCount} books` } : {}),
      ...(g.broadcast?.network ? { tv: g.broadcast.network } : {}),
      ...(p ? { maximusCall: pickFact(p) } : {}),
    };
  });
  const finals = all.filter((g) => g.status === 'final' && inScope(g)).sort((a, b) => top(a) - top(b)).slice(0, 10).map((g) => {
    const our = standing(g);
    const { away, home } = g.teams;
    const awayWon = (away.score ?? 0) > (home.score ?? 0);
    const w = awayWon ? away : home, l = awayWon ? home : away;
    return {
      ...base(g),
      result: `${ranked(w)} beat ${ranked(l)} ${w.score}-${l.score}`,
      ...(w.rank == null && l.rank != null ? { upset: true } : {}),
      ...(our ? { maximusCall: our } : {}),
    };
  });

  const titleMarket = Object.entries(champOdds || {})
    .map(([slug, v]) => ({ team: teamNames[slug] || null, price: v?.bestChanceAmerican ?? v?.american }))
    .filter((t) => t.team && isNum(t.price))
    .sort((a, b) => a.price - b.price)
    .slice(0, 5)
    .map((t) => ({ team: t.team, price: odds(t.price) }));

  return {
    now: `${et(now.toISOString(), { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET`,
    slate: { divisionOneGames: all.length, featuredGames: pool.length },
    counts: { live: liveGames.length, toCome: gamesToCome.length, final: finals.length },
    liveGames,
    gamesToCome,
    finals,
    recommendedToCome: gamesToCome.filter((g) => g.maximusCall?.strength === 'recommended pick').length,
    callsToCome: gamesToCome.filter((g) => g.maximusCall).length,
    topFive: (rankings || []).slice(0, 5).map((r) => `No. ${r.rank} ${r.teamName}${r.recordSummary ? ` (${r.recordSummary})` : ''}`),
    titleMarket,
    headlines: (headlines || []).slice(0, 8).map((x) => x.title).filter(Boolean),
    ids: { live: liveGames.map((g) => g.gameId), toCome: gamesToCome.map((g) => g.gameId) },
  };
}

/** The brief is rewritten when the slate changes shape or the calls change. */
export function ncaamBriefSignature(games, board) {
  const c = { live: 0, upcoming: 0, final: 0 };
  for (const g of (games || []).filter((x) => x.featured)) if (c[g.status] != null) c[g.status] += 1;
  return `l${c.live}|u${c.upcoming}|f${c.final}|p${recommendedPicks(board).map((p) => p.id).sort().join(',')}`;
}

/* ── The factual brief, no model ─────────────────────────────────────── */

function callLine(c) {
  const at = c.price && c.book ? ` (${c.price} at ${c.book})` : '';
  return c.strength === 'recommended pick'
    ? `Our pick is ${c.call}${at}. ${c.why}`.trim()
    : `We lean ${c.call}, at lower conviction. ${c.why}`.trim();
}

function nextLine(g) {
  const parts = [];
  if (g.spread && g.total != null) parts.push(`${g.spread}, total ${g.total}.`);
  else if (g.spread) parts.push(`${g.spread}.`);
  if (g.maximusCall) parts.push(callLine(g.maximusCall));
  else if (g.awayRecord && g.homeRecord) parts.push(`${g.away} is ${g.awayRecord}; ${g.home} is ${g.homeRecord}.`);
  return parts.join(' ');
}

function liveLine(g) {
  const our = g.maximusCall;
  if (our?.standing) {
    const what = our.strength === 'lean' ? `Our lean is ${our.call}.` : `Our pick is ${our.call}.`;
    const how = our.verdict === 'won' ? 'It has already won.' : our.verdict === 'lost' ? 'It has already lost.' : `It is ${our.standing}.`;
    return [what, how, our.why].filter(Boolean).join(' ');
  }
  const where = g.stage === 'under way' ? 'under way' : g.stage === 'halftime' ? 'at halftime' : `in ${g.stage === 'overtime' ? 'overtime' : `the ${g.stage}`}`;
  return `${g.away} at ${g.home} is ${where}.${g.awayRecord && g.homeRecord ? ` ${g.away} came in ${g.awayRecord}, ${g.home} ${g.homeRecord}.` : ''}`;
}

export function buildNcaamEngineBrief(data) {
  const { liveGames, gamesToCome, finals, counts } = data;
  const L = NCAAM_BRIEF_LIMITS;
  let headline;
  if (counts.live > 0) headline = `${count(counts.live)} ${plural(counts.live, 'game')} live${counts.toCome ? `, ${count(counts.toCome).toLowerCase()} still to tip` : ''}`;
  else if (counts.toCome > 0) {
    headline = `${count(counts.toCome)} ${plural(counts.toCome, 'game')} to watch today`;
    if (data.recommendedToCome) headline += `, ${count(data.recommendedToCome).toLowerCase()} ${plural(data.recommendedToCome, 'pick')} on the board`;
  } else if (counts.final > 0) headline = 'Today’s slate is in the books';
  else headline = 'No featured games today';

  const first = gamesToCome[0];
  const dek = [];
  if (first) dek.push(`${first.away} at ${first.home} tips ${counts.live ? 'next' : 'first'} at ${first.tip}.`);
  if (data.slate.divisionOneGames > data.slate.featuredGames) dek.push(`${data.slate.divisionOneGames} Division I games in all today.`);
  if (!first && finals[0]) dek.push(`${finals[0].result}.`);

  const called = gamesToCome.filter((g) => g.maximusCall);
  const best = [...called].sort((a, b) => (b.maximusCall.strength === 'recommended pick') - (a.maximusCall.strength === 'recommended pick') || b.maximusCall.conviction - a.maximusCall.conviction)[0];
  const numbers = [];
  if (best) numbers.push({ value: String(best.maximusCall.conviction), label: `Conviction out of 100 on ${best.maximusCall.call}, ${best.away} at ${best.home}` });
  const high = [...gamesToCome].filter((g) => g.total != null).sort((a, b) => b.total - a.total)[0];
  if (high) numbers.push({ value: String(high.total), label: `The highest total on the featured slate: ${high.away} at ${high.home}` });
  if (data.titleMarket[0]) numbers.push({ value: data.titleMarket[0].price, label: `${data.titleMarket[0].team} to win the national title, the shortest price on the board` });

  let take = '';
  if (best) {
    const c = best.maximusCall;
    take = c.strength === 'recommended pick'
      ? `${c.call}${c.price && c.book ? ` at ${c.price} (${c.book})` : ''} in ${best.away} at ${best.home} is the strongest call left today. ${c.why}`
      : `No number on the board is likely enough to win to recommend, so the strongest call left is a lean: ${c.call} in ${best.away} at ${best.home}. ${c.why} It is tracked and graded like every lean.`;
  } else if (counts.toCome > 0) take = 'Lines are still going up for the games left today. Calls appear on the picks page as books post them.';
  else if (finals.some((g) => g.maximusCall)) {
    const graded = finals.filter((g) => g.maximusCall);
    take = `Today’s calls finished ${graded.filter((g) => g.maximusCall.verdict === 'won').length}-${graded.filter((g) => g.maximusCall.verdict === 'lost').length} on the featured games.`;
  }

  const t = data.titleMarket;
  const also = t.length >= 3 ? `${t[0].team} is the ${t[0].price} favorite to win the national title, ahead of ${t[1].team} (${t[1].price}) and ${t[2].team} (${t[2].price}).` : '';
  return {
    headline, dek: dek.join(' '),
    now: liveGames.slice().sort((a, b) => Number(Boolean(b.maximusCall)) - Number(Boolean(a.maximusCall))).slice(0, L.now).map((g) => ({ gameId: g.gameId, text: liveLine(g) })),
    next: gamesToCome.slice().sort((a, b) => Number(Boolean(b.maximusCall)) - Number(Boolean(a.maximusCall))).slice(0, L.next)
      .sort((a, b) => data.ids.toCome.indexOf(a.gameId) - data.ids.toCome.indexOf(b.gameId))
      .map((g) => ({ gameId: g.gameId, text: nextLine(g) })).filter((x) => x.text),
    numbers: numbers.slice(0, L.numbers), take, also, source: 'engine',
  };
}

/* ── Claude: the same brief, in Maximus's voice ─────────────────────── */

export function ncaamBriefPrompt(data, base) {
  const L = NCAAM_BRIEF_LIMITS;
  const { ids, ...facts } = data; // eslint-disable-line no-unused-vars
  const system = `You are Maximus, the voice of Maximus Sports: a sports-betting model with a sense of humor. You write the men's college basketball brief on the home page.

VOICE
- Dry, not loud. Short sentences, one idea each. Talk to one bettor, like a sharp friend with the model open.
- The numbers carry the confidence; adjectives do not. One dry line in the whole brief at most. No emoji, no hype.
- Have a read on everything: say what a number means for someone deciding on today's card. A line that only restates the data is a failure.
- Sentence case. Name a game as away at home. Use a team's rank the way the data writes it ("No. 13 Duke").

TIME
- It is ${data.now}. Games in liveGames are being played now; games in gamesToCome have not started; finals are over.
- Lead with what is live or about to tip. A finished game is context only, unless nothing is live and nothing is left.

WHAT TO USE
- ONLY the JSON data. Every team, number, price, book, record and fact must be in it. Do not add players, injuries, coaches, history or storylines from memory. A player may be named only if a headline names him, and only for what that headline says.
- Every game you write about gets its line: the spread and the total exactly as given. Prices keep their sign (+150, -110).
- NO ARITHMETIC. Never add, subtract, average, round or compare numbers to make a new one. Every number you write must appear in the data as written.
- Our calls are only the maximusCall entries. Each has a "strength". A "recommended pick" is a spread or total that wins more often than not at the number one sportsbook is hanging, by the consensus of every book: state it with its line, price, book and win chance. A "lean" is the ratings' side at lower conviction: say it is a lean once, in a few words, then give the call and the reason with confidence. Never call a lean a pick, and never write "no picks" when a lean exists.
- The reason for a call is its "why". If a call has no "why", give no reason. Never make one up.
- When a game has no maximusCall, write about the game. Do not say we have nothing on it.
- "conviction" is a ranking out of 100, not a probability. Never call it a win chance.
- Do NOT state a live score, the clock or time left: the page shows the score beside your line. Say where a call stands in the words of "standing".
- Write only about what the data has. Never mention what it lacks.
- No guarantees, no "lock", no "can't lose", no profanity.

FORMAT
Reply with one JSON object and nothing else. No markdown, no code fence.
{
  "headline": "max ${L.headline} characters, no period, about right now",
  "dek": "one sentence, aim for under 110 characters and never over ${L.dek}, setting up today",
  "now": [{ "gameId": "from liveGames", "text": "one sentence, two short ones at most; aim for under 130 characters and never over ${L.item}" }],
  "next": [{ "gameId": "from gamesToCome", "text": "one sentence, two short ones at most; aim for under 130 characters and never over ${L.item}" }],
  "numbers": [{ "value": "digits only: a number, a price or a record from the data (71, 151.5, +260, 8-0). Never a word and never a pick such as Over 151.5", "label": "what it is and why it matters, max ${L.label} characters" }],
  "take": "Maximus's own read on the best thing left on the board, two sentences, aim for under 190 characters and never over ${L.take}. If a maximusCall is still to come, this is about the strongest one.",
  "also": "optional: one short paragraph on the title market, the top of the poll or the day's biggest headline, max ${L.also} characters. Empty string if it adds nothing."
}
- The page prints the two teams, the tip time and the network beside every "now" and "next" line. Do not open a line with the matchup or the time. Start with the line or with your read.
- "now": up to ${L.now} live games, our calls first. Empty array if nothing is live.
- "next": up to ${L.next} games still to come, games with a maximusCall first, in tip-off order. Empty array if none are left.
- "numbers": exactly 3 when the data supports it. Each must be a different kind of fact.
- Do not start two items the same way. Do not repeat a fact across sections: a number used in a line is not used again in "numbers" or "take".
- This is read on a phone. Every line is short: the line, then the read. Leave out a game that has no spread and no maximusCall unless it is the only game left.`;
  const user = `DATA:\n${JSON.stringify(facts)}\n\nA plain version of this brief, for reference on what matters (rewrite it, do not copy it):\n${JSON.stringify({ headline: base.headline, now: base.now, next: base.next })}\n\nWrite the brief now as one JSON object.`;
  return { system, user };
}

const clip = (t, n) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  return stop > n * 0.5 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};
const stripEmoji = (t) => String(t ?? '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F|\u200D/gu, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
const HYPE = /\b(lock of the|mortal lock|guaranteed|can'?t lose|sure thing|free money|easy money|risk-free|bet the house|no-brainer|never (?:lose|miss))\b/i;

/** Check a model reply against the data. Returns a clean brief, or null when it is not usable. */
export function parseNcaamBrief(raw, data) {
  if (!raw || typeof raw !== 'string') return null;
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let obj;
  try { obj = JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
  if (!obj || typeof obj.headline !== 'string' || obj.headline.trim().length < 4) return null;
  if (HYPE.test(JSON.stringify(obj))) return null;

  const L = NCAAM_BRIEF_LIMITS;
  const liveIds = new Set(data.ids.live);
  const nextIds = new Set(data.ids.toCome);
  const fix = (t) => stripEmoji(fixPositiveOdds(String(t ?? '')));
  const items = (list, ids, max) => (Array.isArray(list) ? list : [])
    .filter((x) => x && typeof x.text === 'string' && x.text.trim() && ids.has(String(x.gameId)))
    .filter((x, i, all) => all.findIndex((y) => String(y.gameId) === String(x.gameId)) === i)
    .slice(0, max)
    .map((x) => ({ gameId: String(x.gameId), text: clip(dropMatchupLabel(fix(x.text)), L.item) }));
  const now = items(obj.now, liveIds, L.now);
  const next = items(obj.next, nextIds, L.next);
  if (liveIds.size > 0 && now.length === 0) return null;
  if (liveIds.size === 0 && nextIds.size > 0 && next.length === 0) return null;
  const order = new Map(data.ids.toCome.map((id, i) => [id, i]));
  next.sort((a, b) => order.get(a.gameId) - order.get(b.gameId));
  return {
    headline: clip(fix(obj.headline), L.headline).replace(/[.]$/, ''),
    dek: clip(fix(obj.dek), L.dek),
    now, next,
    numbers: (Array.isArray(obj.numbers) ? obj.numbers : [])
      .filter((x) => x && isFigure(x.value) && typeof x.label === 'string' && x.label.trim())
      .slice(0, L.numbers)
      .map((x) => ({ value: clip(fixPositiveOdds(String(x.value)), L.value), label: clip(fix(x.label), L.label) })),
    take: clip(fix(obj.take), L.take),
    also: clip(fix(obj.also), L.also),
    source: 'claude',
  };
}

/** The brief as plain paragraphs, for anything that wants text. */
export function ncaamBriefToText(brief, data) {
  if (!brief) return '';
  const name = new Map([...data.liveGames, ...data.gamesToCome].map((g) => [g.gameId, `**${g.away} at ${g.home}**`]));
  const list = (items) => items.map((x) => `${name.get(x.gameId) || ''}: ${x.text}`).join(' ');
  return [
    [brief.headline ? `${brief.headline}.` : '', brief.dek].filter(Boolean).join(' '),
    brief.now.length ? list(brief.now) : '',
    brief.next.length ? list(brief.next) : '',
    brief.take, brief.also,
  ].filter(Boolean).join('\n\n');
}
