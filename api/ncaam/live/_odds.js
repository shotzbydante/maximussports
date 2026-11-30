/**
 * NCAAM odds: every sportsbook's spread, total and moneyline for each game
 * from The Odds API (basketball_ncaab), matched to ESPN's games.
 *
 * The two feeds name schools differently ("CSU Northridge" and "Cal State
 * Northridge"), so a game is matched on tip-off time first and on the team
 * names second: among the odds events that start within a few minutes of
 * the ESPN game, the one whose two names share the most words wins, and
 * only if both names clear a floor.
 *
 * One pull costs three credits. The result is shared across serverless
 * instances through KV, so page traffic and the scheduled build use the
 * same pull. `NCAAM_ODDS_TTL_MIN` (default 15) sets how long it is kept.
 */

import { createCache, coalesce } from '../../_cache.js';
import { getJson, setJson } from '../../_globalCache.js';

const ODDS_BASE = 'https://api.the-odds-api.com/v4/sports/basketball_ncaab/odds';
const FETCH_TIMEOUT_MS = 7000;
const KV_KEY = 'ncaam:odds:books:v1';
const ttlMs = () => Math.max(2, Number(process.env.NCAAM_ODDS_TTL_MIN) || 15) * 60_000;
const local = createCache(60_000);
const START_WINDOW_MS = 45 * 60_000;
// Above a half: "North Carolina Tar Heels" and "North Carolina Central Eagles" share exactly half their words.
const MIN_NAME_SCORE = 0.6;

let quota = { remaining: null, used: null, at: null };
export function getOddsQuota() { return quota; }

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function roundHalf(v) {
  if (v == null || !Number.isFinite(v)) return null;
  const r = Math.round(v * 2) / 2;
  return r === 0 ? 0 : r;
}
/** The middle moneyline across books, taken on win probability. */
function medianAmerican(prices) {
  const list = prices.filter((a) => Number.isFinite(a) && a !== 0);
  if (!list.length) return null;
  const p = median(list.map((a) => (a < 0 ? -a / (-a + 100) : 100 / (a + 100))));
  if (!(p > 0 && p < 1)) return null;
  return Math.round(p >= 0.5 ? -(p / (1 - p)) * 100 : ((1 - p) / p) * 100);
}

const STOP = new Set(['university', 'of', 'the', 'at', 'college']);
const EXPAND = { st: 'state', csu: 'cal state', uconn: 'connecticut', umass: 'massachusetts', ole: 'mississippi', miss: 'mississippi', nc: 'north carolina', so: 'southern', n: 'north', s: 'south', e: 'eastern', w: 'western', intl: 'international', ft: 'fort', mt: 'mount' };

/** A school name as a set of plain words, for comparing two feeds' spellings. */
export function nameTokens(name) {
  const words = String(name || '').toLowerCase()
    // "St. John's" and "Saint Mary's" are saints; "Michigan St" is a state.
    .replace(/\b(st\.?|saint)\s+(?=[a-z]+['’]s\b)/g, 'saint ')
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
  const out = new Set();
  for (const w of words) {
    if (STOP.has(w)) continue;
    for (const part of (EXPAND[w] || w).split(' ')) out.add(part);
  }
  return out;
}

/** Share of the longer name's words that the two names have in common, 0 to 1. */
export function nameScore(a, b) {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.size || !y.size) return 0;
  let hit = 0;
  for (const w of x) if (y.has(w)) hit += 1;
  return hit / Math.max(x.size, y.size);
}

async function fetchOddsApi() {
  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({ apiKey, regions: 'us', markets: 'spreads,totals,h2h', oddsFormat: 'american', dateFormat: 'iso' });
    const r = await fetch(`${ODDS_BASE}?${params}`, { signal: controller.signal });
    const remaining = Number(r.headers?.get?.('x-requests-remaining'));
    const used = Number(r.headers?.get?.('x-requests-used'));
    quota = { remaining: Number.isFinite(remaining) ? remaining : null, used: Number.isFinite(used) ? used : null, at: new Date().toISOString() };
    if (!r.ok) { console.warn(`[ncaam/_odds] Odds API ${r.status}`); return null; }
    const data = await r.json();
    return Array.isArray(data) ? data : null;
  } catch (err) {
    console.warn('[ncaam/_odds] fetch error:', err?.message);
    return null;
  } finally { clearTimeout(timer); }
}

/** One odds event as per-book offers. Home and away are the odds feed's own. */
export function parseOddsEvent(ev) {
  if (!ev?.home_team || !ev?.away_team) return null;
  const price = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const books = [];
  for (const bm of ev.bookmakers || []) {
    const book = { key: bm.key, title: bm.title || bm.key, lastUpdate: bm.last_update || null };
    for (const mkt of bm.markets || []) {
      const outs = mkt.outcomes || [];
      const homeOut = outs.find((o) => o.name === ev.home_team);
      const awayOut = outs.find((o) => o.name === ev.away_team);
      if (mkt.key === 'spreads' && homeOut?.point != null) {
        book.spread = { homeLine: homeOut.point, homePrice: price(homeOut.price), awayPrice: price(awayOut?.price), lastUpdate: mkt.last_update || book.lastUpdate };
      } else if (mkt.key === 'totals') {
        const over = outs.find((o) => o.name === 'Over');
        const under = outs.find((o) => o.name === 'Under');
        if (over?.point != null) book.total = { line: over.point, overPrice: price(over.price), underPrice: price(under?.price), lastUpdate: mkt.last_update || book.lastUpdate };
      } else if (mkt.key === 'h2h' && homeOut?.price != null && awayOut?.price != null) {
        book.h2h = { home: homeOut.price, away: awayOut.price, lastUpdate: mkt.last_update || book.lastUpdate };
      }
    }
    if (book.spread || book.total || book.h2h) books.push(book);
  }
  return { home: ev.home_team, away: ev.away_team, commenceTime: ev.commence_time || null, books };
}

/** The same book with home and away swapped, for a game the two feeds list the other way round. */
function flipBook(b) {
  return {
    ...b,
    spread: b.spread ? { ...b.spread, homeLine: -b.spread.homeLine, homePrice: b.spread.awayPrice, awayPrice: b.spread.homePrice } : undefined,
    h2h: b.h2h ? { ...b.h2h, home: b.h2h.away, away: b.h2h.home } : undefined,
  };
}

/** The odds event for one ESPN game, with its books oriented to ESPN's home team. Null when none matches. */
export function matchOdds(game, events) {
  const start = Date.parse(game?.startTime || '');
  const home = game?.teams?.home?.fullName;
  const away = game?.teams?.away?.fullName;
  let best = null;
  for (const ev of events || []) {
    const t = Date.parse(ev.commenceTime || '');
    if (Number.isFinite(start) && Number.isFinite(t) && Math.abs(t - start) > START_WINDOW_MS) continue;
    const straight = Math.min(nameScore(home, ev.home), nameScore(away, ev.away));
    const flipped = Math.min(nameScore(home, ev.away), nameScore(away, ev.home));
    const score = Math.max(straight, flipped);
    if (score >= MIN_NAME_SCORE && (!best || score > best.score)) best = { ev, score, flipped: flipped > straight };
  }
  if (!best) return null;
  return { books: best.flipped ? best.ev.books.map(flipBook) : best.ev.books, score: best.score };
}

/** Per-book offers plus the consensus numbers the pages show. */
export function mergeOdds(games, events) {
  return (games || []).map((game) => {
    const hit = matchOdds(game, events);
    if (!hit || hit.books.length === 0) return game;
    const { books } = hit;
    const spreads = books.filter((b) => b.spread).map((b) => b.spread.homeLine);
    const totals = books.filter((b) => b.total).map((b) => b.total.line);
    const homeMl = medianAmerican(books.filter((b) => b.h2h).map((b) => b.h2h.home));
    const awayMl = medianAmerican(books.filter((b) => b.h2h).map((b) => b.h2h.away));
    const live = game.status !== 'upcoming';
    const m = game.market || {};
    return {
      ...game,
      market: {
        ...m,
        // Once a game has tipped the feed carries in-play numbers; keep the pregame ones we already had.
        pregameSpread: live ? m.pregameSpread : (roundHalf(median(spreads)) ?? m.pregameSpread),
        pregameTotal: live ? m.pregameTotal : (roundHalf(median(totals)) ?? m.pregameTotal),
        moneyline: live ? m.moneyline : (homeMl != null && awayMl != null ? { home: homeMl, away: awayMl } : m.moneyline),
        booksCount: live ? m.booksCount : books.length,
        books: live ? [] : books,
      },
    };
  });
}

/** Parsed odds events, from this instance, then KV, then a fresh pull. */
export async function loadOddsEvents({ force = false } = {}) {
  if (!process.env.ODDS_API_KEY) return { events: [], asOf: null, source: 'no_key' };
  const hot = !force && local.get(KV_KEY);
  if (hot) return hot;
  return coalesce(KV_KEY, async () => {
    const stored = await getJson(KV_KEY).catch(() => null);
    if (!force && stored?.events && Date.now() - (stored.asOfMs || 0) < ttlMs()) {
      const out = { events: stored.events, asOf: stored.asOfMs, source: 'kv' };
      local.set(KV_KEY, out);
      return out;
    }
    const raw = await fetchOddsApi();
    if (raw) {
      const events = raw.map(parseOddsEvent).filter(Boolean);
      const out = { events, asOf: Date.now(), source: 'fresh' };
      local.set(KV_KEY, out);
      await setJson(KV_KEY, { events, asOfMs: out.asOf }, { exSeconds: 6 * 3600 }).catch(() => {});
      return out;
    }
    // The pull failed: an older pull is better than no lines.
    if (stored?.events) return { events: stored.events, asOf: stored.asOfMs, source: 'kv_stale' };
    return { events: [], asOf: null, source: 'empty' };
  });
}

export async function enrichGamesWithOdds(games, opts = {}) {
  if (!games || games.length === 0) return { games: games || [], oddsAsOf: null };
  try {
    const { events, asOf } = await loadOddsEvents(opts);
    return { games: mergeOdds(games, events), oddsAsOf: asOf };
  } catch (err) {
    console.warn('[ncaam/_odds] enrichment failed:', err?.message);
    return { games, oddsAsOf: null };
  }
}
