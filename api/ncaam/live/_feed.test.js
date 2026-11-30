import { describe, it, expect } from 'vitest';
import { normalizeEvent } from './_normalize.js';
import { nameScore, matchOdds, mergeOdds, parseOddsEvent } from './_odds.js';

const comp = (id, name, short, homeAway, rank = 99, score = null) => ({
  homeAway, score, curatedRank: { current: rank }, records: [{ name: 'overall', summary: '5-2' }],
  team: { id, displayName: name, shortDisplayName: short, location: short, abbreviation: short.toUpperCase().slice(0, 4), logo: `https://x/${id}.png` },
});
const event = (over = {}) => ({
  id: '401', date: '2026-12-01T00:00Z',
  competitions: [{
    neutralSite: false, venue: { fullName: 'Cameron Indoor Stadium', address: { city: 'Durham', state: 'NC' } },
    status: { period: 0, type: { state: 'pre', name: 'STATUS_SCHEDULED' } },
    competitors: [comp('150', 'Duke Blue Devils', 'Duke', 'home', 13), comp('2520', 'Rider Broncs', 'Rider', 'away')],
    broadcasts: [{ market: 'national', names: ['ESPN'] }],
    ...over,
  }],
});

describe('ncaam normalizeEvent', () => {
  it('keeps our slug for a team with a page and keys the rest by ESPN id', () => {
    const g = normalizeEvent(event());
    expect(g.teams.home).toMatchObject({ slug: 'duke-blue-devils', hasPage: true, name: 'Duke', rank: 13, record: '5-2' });
    expect(g.teams.away).toMatchObject({ slug: 'ncaa-2520', hasPage: false, name: 'Rider', rank: null });
    expect(g.featured).toBe(true);
    expect(g.status).toBe('upcoming');
    expect(g.broadcast.network).toBe('ESPN');
  });

  it('reads halves and overtime, and drops a postponed game', () => {
    const live = normalizeEvent(event({ status: { period: 3, displayClock: '2:10', type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '2:10 - OT' } } }));
    expect(live.status).toBe('live');
    expect(live.gameState).toMatchObject({ isOvertime: true, overtimeCount: 1, clock: '2:10' });
    expect(normalizeEvent(event({ status: { type: { state: 'post', name: 'STATUS_POSTPONED' } } }))).toBeNull();
  });

  it('does not feature a game between two teams we neither rank nor cover', () => {
    const g = normalizeEvent(event({ competitors: [comp('314', 'Iona Gaels', 'Iona', 'home'), comp('2520', 'Rider Broncs', 'Rider', 'away')] }));
    expect(g.featured).toBe(false);
  });
});

describe('ncaam odds matching', () => {
  it('scores two spellings of one school high and two schools low', () => {
    expect(nameScore('CSU Northridge Matadors', 'Cal State Northridge Matadors')).toBe(1);
    expect(nameScore('Michigan St Spartans', 'Michigan State Spartans')).toBe(1);
    expect(nameScore("St. John's Red Storm", "Saint John's Red Storm")).toBe(1);
    expect(nameScore('Miami (OH) RedHawks', 'Miami Hurricanes')).toBeLessThan(0.5);
    expect(nameScore('North Carolina Tar Heels', 'North Carolina Central Eagles')).toBeLessThan(0.6);
    expect(nameScore('Houston Cougars', 'Houston Christian Huskies')).toBeLessThan(0.5);
  });

  const book = (home, away, line) => ({ key: 'fanduel', title: 'FanDuel', last_update: '2026-11-30T20:00:00Z', markets: [
    { key: 'spreads', outcomes: [{ name: home, point: line, price: -110 }, { name: away, point: -line, price: -110 }] },
    { key: 'totals', outcomes: [{ name: 'Over', point: 140.5, price: -110 }, { name: 'Under', point: 140.5, price: -110 }] },
    { key: 'h2h', outcomes: [{ name: home, price: -300 }, { name: away, price: 240 }] },
  ] });
  const game = normalizeEvent(event());

  it('matches on tip-off time and names, and turns the books round when the feeds disagree on the home team', () => {
    const flipped = parseOddsEvent({ home_team: 'Rider Broncs', away_team: 'Duke Blue Devils', commence_time: '2026-12-01T00:00:00Z', bookmakers: [book('Rider Broncs', 'Duke Blue Devils', 18.5)] });
    const hit = matchOdds(game, [flipped]);
    expect(hit.books[0].spread.homeLine).toBe(-18.5);
    expect(hit.books[0].h2h).toMatchObject({ home: 240, away: -300 });
    const [merged] = mergeOdds([game], [flipped]);
    expect(merged.market).toMatchObject({ pregameSpread: -18.5, pregameTotal: 140.5, booksCount: 1 });
  });

  it('does not match the same teams on another day', () => {
    const later = parseOddsEvent({ home_team: 'Duke Blue Devils', away_team: 'Rider Broncs', commence_time: '2026-12-03T00:00:00Z', bookmakers: [book('Duke Blue Devils', 'Rider Broncs', -18.5)] });
    expect(matchOdds(game, [later])).toBeNull();
  });

  it('keeps the pregame line once a game is live', () => {
    const live = { ...game, status: 'live', market: { ...game.market, pregameSpread: -17.5 } };
    const now = parseOddsEvent({ home_team: 'Duke Blue Devils', away_team: 'Rider Broncs', commence_time: '2026-12-01T00:00:00Z', bookmakers: [book('Duke Blue Devils', 'Rider Broncs', -9.5)] });
    expect(mergeOdds([live], [now])[0].market.pregameSpread).toBe(-17.5);
  });
});
