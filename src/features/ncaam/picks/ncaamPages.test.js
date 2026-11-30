import { describe, it, expect } from 'vitest';
import { buildNcaamPicks } from './buildNcaamPicks.js';
import { buildRatings } from './ratings.js';
import { applyLocks, ticketEv, closingLineValue, startedPick } from './locks.js';
import { freeCalls, leadCalls, ncaamLiveStatus, minutesPlayed, quoteFor, recommendedPicks } from './pickHelpers.js';
import { team, book, game, roundRobin } from './fixtures.js';
import { buildNcaamBriefData, buildNcaamEngineBrief, parseNcaamBrief } from '../../../../api/_lib/ncaamBrief.js';
import { splitTeamMentions } from '../../../components/ncaam/ncaamFormat.js';
import { schoolName } from '../schoolName.js';
import { pageContext, launcherAllowed, starters, ideas, peekLine } from '../../../components/ask/askContext.js';

const NOW = new Date('2026-11-30T20:05:00Z');
const duke = team('duke-blue-devils', 'Duke', { rank: 13 });
const kansas = team('kansas-jayhawks', 'Kansas', { rank: 9 });
const flat = ['fanduel', 'draftkings', 'betmgm', 'caesars', 'espnbet', 'betrivers'].map((k) => book(k));
const ratings = buildRatings(roundRobin({ 'duke-blue-devils': [8, -6], 'kansas-jayhawks': [4, -2], c: [0, 0], d: [-3, 2], e: [-4, 3], f: [-5, 3] }), { ridge: 0.5 });
const board = () => buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, book('slowbook', { spread: -8 })])], ratings, now: NOW });

describe('ncaam locks', () => {
  const row = (p, over = {}) => ({
    pick_key: p.id, game_id: p.gameId, market_type: p.market.type, selection_side: p.selection.side, line_value: p.market.line,
    price_american: p.market.priceAmerican, tier: p.tier, book: p.book.title, locked_at: '2026-11-30T19:00:00Z', expected_value: p.ev, payload: p, rationale: p.rationale, ...over,
  });

  it('keeps showing a locked pick after the book moves back to the market', () => {
    const locked = board().heroPicks[0];
    const later = buildNcaamPicks({ games: [game(1, duke, kansas, flat)], ratings, now: NOW });
    expect(later.heroPicks).toHaveLength(0);
    applyLocks(later, [row(locked)]);
    expect(later.heroPicks.map((p) => p.id)).toEqual([locked.id]);
    expect(later.heroPicks[0].lock).toMatchObject({ line: 8, price: -110, book: 'SLOWBOOK' });
    // The ratings' side lean gives way to the locked side bet.
    expect(later.fullSlatePicks.filter((p) => p.market.type !== 'total')).toHaveLength(1);
    expect(later.byGame[0].picks.runline.id).toBe(locked.id);
  });

  it('prices a ticket against a newer fair number', () => {
    expect(ticketEv({ market: 'runline', side: 'away', line: 8, price: -110 }, { fairMargin: 6.5 })).toBeGreaterThan(0.04);
    expect(ticketEv({ market: 'runline', side: 'away', line: 8, price: -110 }, { fairMargin: 9.5 })).toBeLessThan(0);
    expect(ticketEv({ market: 'total', side: 'over', line: 140, price: -110 }, {})).toBeNull();
  });

  it('measures a locked number against the close', () => {
    const v = closingLineValue({ market_type: 'runline', selection_side: 'away', line_value: 8, price_american: -110 }, { spread_home: -6.5, fair_margin: 6.5 });
    expect(v).toMatchObject({ closingLine: 6.5, clvPoints: 1.5 });
    const t = closingLineValue({ market_type: 'total', selection_side: 'under', line_value: 141, price_american: -110 }, { total: 139.5, fair_total: 139.5 });
    expect(t.clvPoints).toBe(1.5);
  });

  it('names a started pick from the game', () => {
    const g = game(1, duke, kansas, []);
    expect(startedPick({ pick_key: 'ncaam-1-runline-away', game_id: '1', market_type: 'runline', selection_side: 'away', line_value: 8, price_american: -110, tier: 'tier1', book: 'X' }, g))
      .toMatchObject({ label: 'Kansas +8', role: 'pick', market: 'runline', line: 8 });
  });
});

describe('ncaam pick helpers', () => {
  it('opens with the picks, topped up with one lean a game', () => {
    const b = board();
    const lead = leadCalls(b, 5, { now: NOW.getTime() });
    expect(lead[0].pickRole).toBe('hero');
    expect(new Set(lead.map((p) => p.gameId)).size).toBe(lead.length);
    expect(recommendedPicks(b)).toHaveLength(1);
    // Signed out: the picks, topped up to three.
    expect(freeCalls(b, { now: NOW.getTime() }).length).toBeLessThanOrEqual(3);
    expect(freeCalls(b, { now: NOW.getTime() })[0].pickRole).toBe('hero');
  });

  it('quotes the book a pick is at', () => {
    const b = board();
    const q = quoteFor(b.heroPicks[0], { books: [{ key: 'slowbook', title: 'SLOWBOOK', spread: { homeLine: -8 }, total: { line: 145.5 }, h2h: { home: -260, away: 210 } }] });
    expect(q).toMatchObject({ source: 'SLOWBOOK', isBook: true, spreadHome: -8 });
    expect(quoteFor(b.heroPicks[0], { market: { spreadHome: -6.5, total: 145.5, books: 7 } }).source).toBe('a consensus of 7 books');
  });

  const live = (period, clock, away, home) => ({ status: 'live', teams: { away: { score: away, abbrev: 'KU' }, home: { score: home, abbrev: 'DUKE' } }, gameState: { period, clock, periodLabel: `${clock} - ${period === 1 ? '1st' : '2nd'} Half`, isLive: true } });

  it('counts two 20-minute halves', () => {
    expect(minutesPlayed(live(1, '12:00', 0, 0))).toBe(8);
    expect(minutesPlayed(live(2, '5:00', 0, 0))).toBe(35);
    expect(minutesPlayed({ gameState: { period: 3, clock: '3:00', periodLabel: '3:00 - OT' } })).toBe(42);
  });

  it('reads a live total against its pace, and not in the first minutes', () => {
    expect(ncaamLiveStatus({ market: 'total', side: 'over', line: 140.5 }, live(1, '15:00', 8, 9)).plain).toBe('too early to read');
    const s = ncaamLiveStatus({ market: 'total', side: 'over', line: 140.5 }, live(2, '10:00', 40, 38));
    expect(s.verdict).toBe('behind');
    expect(s.text).toMatch(/on pace for about 104/);
    expect(ncaamLiveStatus({ market: 'runline', side: 'away', line: 8 }, live(2, '10:00', 40, 44)).verdict).toBe('ahead');
  });
});

describe('ncaam brief', () => {
  const g = { ...game(1, duke, kansas, []), market: { pregameSpread: -6.5, pregameTotal: 145.5, moneyline: { home: -260, away: 210 }, booksCount: 7 } };
  const data = () => buildNcaamBriefData({ games: [g], board: board(), now: NOW });

  it('states a pick with its price and book, and never does arithmetic', () => {
    const d = data();
    expect(d.gamesToCome[0]).toMatchObject({ away: 'No. 9 Kansas', home: 'No. 13 Duke', spread: 'Duke -6.5', total: 145.5 });
    expect(d.gamesToCome[0].maximusCall).toMatchObject({ call: 'Kansas +8', strength: 'recommended pick', price: '-110', book: 'SLOWBOOK' });
    const brief = buildNcaamEngineBrief(d);
    expect(brief.headline).toBe('One game to watch today, one pick on the board');
    expect(brief.next[0].text).toMatch(/Our pick is Kansas \+8 \(-110 at SLOWBOOK\)/);
    expect(brief.take).toMatch(/strongest call left today/);
  });

  it('leads with a lean when nothing is recommended, and says it is one', () => {
    const d = buildNcaamBriefData({ games: [g], board: buildNcaamPicks({ games: [game(1, duke, kansas, flat)], ratings, now: NOW }), now: NOW });
    const brief = buildNcaamEngineBrief(d);
    expect(brief.next[0].text).toMatch(/We lean .* at lower conviction/);
    expect(brief.take).toMatch(/is a lean/);
    expect(JSON.stringify(brief)).not.toMatch(/no picks/i);
  });

  it('throws away a model reply that hypes or names a game off the slate', () => {
    const d = data();
    const ok = { headline: 'Kansas gets eight in Durham', dek: 'x', now: [], next: [{ gameId: '1', text: 'Duke -6.5, total 145.5. Kansas +8 at -110 is the price.' }], numbers: [{ value: '89', label: 'Conviction on Kansas +8' }, { value: 'Over 145', label: 'not a figure' }], take: 't', also: '' };
    const parsed = parseNcaamBrief(JSON.stringify(ok), d);
    expect(parsed.next).toHaveLength(1);
    expect(parsed.numbers).toHaveLength(1);
    expect(parseNcaamBrief(JSON.stringify({ ...ok, take: 'Lock of the day.' }), d)).toBeNull();
    expect(parseNcaamBrief(JSON.stringify({ ...ok, next: [{ gameId: '999', text: 'A game that is not on the slate at all.' }] }), d)).toBeNull();
  });
});

describe('ncaam page text and Ask context', () => {
  it('finds the teams on screen in a sentence, whole words only', () => {
    const parts = splitTeamMentions('Duke lays 6.5; Kansas gets it. Dukes of nothing.', [duke, kansas]);
    expect(parts.filter((p) => p.team).map((p) => p.text)).toEqual(['Duke', 'Kansas']);
  });

  it('takes one- and two-word mascots off a team name', () => {
    expect(schoolName('Duke Blue Devils')).toBe('Duke');
    expect(schoolName('North Carolina Tar Heels')).toBe('North Carolina');
    expect(schoolName('Michigan State Spartans')).toBe('Michigan State');
    expect(schoolName("St. John's Red Storm")).toBe("St. John's");
  });

  it('knows a college page from an NFL one', () => {
    expect(pageContext('/ncaam')).toMatchObject({ league: 'ncaam', kind: 'home' });
    expect(pageContext('/ncaam/insights')).toMatchObject({ league: 'ncaam', kind: 'picks' });
    expect(pageContext('/ncaam/games/401900001')).toMatchObject({ league: 'ncaam', kind: 'game', gameId: '401900001' });
    expect(pageContext('/ncaam/teams/duke-blue-devils')).toMatchObject({ league: 'ncaam', kind: 'team', teams: ['duke-blue-devils'] });
    expect(pageContext('/nfl/insights').league).toBeUndefined();
    expect(launcherAllowed('/ncaam/games')).toBe(true);
    expect(launcherAllowed('/nba')).toBe(false);
  });

  it('offers college questions on a college page', () => {
    const ctx = pageContext('/ncaam/teams/duke-blue-devils');
    expect(starters(ctx)[0]).toBe('How good is Duke this season?');
    expect(peekLine(pageContext('/ncaam'), { ncaam: { picks: 2 } }).question).toMatch(/college basketball/);
    const all = ideas(pageContext('/ncaam')).flatMap((s) => s.items);
    expect(all.length).toBeGreaterThan(10);
    // Nothing the college tools cannot answer.
    expect(all.some((i) => /injur|quarterback|weather/i.test(i.question))).toBe(false);
  });
});
