/**
 * The Dec 10 2026 incident: late on Thursday the college board had rolled on
 * to Friday's games, but the chat tools only knew Thursday's slate. Asked to
 * break down a Friday pick (Lamar at Oregon State), the game lookup found
 * Lamar's finished Thursday game instead and the model told the visitor its
 * own real picks were made up. It also quoted a "4-5" it had counted itself.
 */
import { describe, it, expect } from 'vitest';
import { createNcaamConnector, findCbbGame, findCbbGames, tipDay, tally } from './ncaam.js';
import { runTool } from './tools.js';
import { HOUSE_RULES } from './agent.js';
import { limitsFor, TIERS } from './policy.js';
import { ungroundedRecords, recordsIn } from './grounding.js';
import { shiftDay } from '../ncaamSlate.js';
import { buildNcaamPicks } from '../../../src/features/ncaam/picks/buildNcaamPicks.js';
import { buildRatings } from '../../../src/features/ncaam/picks/ratings.js';
import { team, book, game, roundRobin } from '../../../src/features/ncaam/picks/fixtures.js';

const etToday = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const etTomorrow = shiftDay(etToday, 1);
// 7:30 PM ET tomorrow (00:30 UTC the day after), well clear of midnight either way.
const tomorrowTip = `${shiftDay(etToday, 2)}T00:30:00Z`;
const earlierToday = new Date(Date.now() - 3 * 3600e3).toISOString();

const lamar = team('lamar', 'Lamar', { record: '6-4' });
const portland = team('portland', 'Portland', { record: '5-6' });
const oregonState = team('oregon-state', 'Oregon State', { record: '10-0' });
const at = new Date().toISOString();
const books = [...['fanduel', 'draftkings', 'betmgm', 'caesars', 'espnbet', 'betrivers'].map((k) => book(k, { at })), book('slowbook', { spread: -8, at })];
const market = { books, pregameSpread: -6.5, pregameTotal: 166.5, moneyline: { home: -260, away: 210 }, booksCount: 7 };

// Thursday: Lamar at Portland, final. Friday: Lamar at Oregon State, not started.
const thursday = { ...game('300', portland, lamar, books, { startTime: earlierToday, status: 'final' }), market, gameState: {} };
thursday.teams.away = { ...lamar, score: 79 };
thursday.teams.home = { ...portland, score: 88 };
const friday = { ...game('301', oregonState, lamar, books, { startTime: tomorrowTip }), market, gameState: {} };

const ratings = buildRatings(roundRobin({ 'oregon-state': [8, -6], lamar: [4, -2], portland: [0, 0], d: [-3, 2], e: [-4, 3], f: [-5, 3] }), { ridge: 0.5 });
// Tomorrow's 7:30 PM ET tip is more than 24 hours off for most of the day; a wider window keeps this fixture's pick at any hour.
const board = buildNcaamPicks({ games: [friday], ratings, config: { lockWindowHours: 72 } });
for (const d of board.byGame) d.books = books;
const started = (over) => ({ id: 'x', gameId: '300', market: 'total', side: 'under', line: 164.5, price: -118, book: 'BetRivers', label: 'Under 164.5', role: 'pick', ...over });
board.startedPicks = [
  started({ id: 'ncaam-300-total-under' }),
  started({ id: 'ncaam-300-runline-away', market: 'runline', side: 'away', line: -1.5, price: -120, label: 'Lamar -1.5' }),
];

const slates = { [etToday]: [thursday], [etTomorrow]: [friday] };
function ctx(tier = TIERS.PRO) {
  const ncaam = createNcaamConnector({
    getSlate: async ({ date } = {}) => ({ games: slates[date || etToday] || [], date: date || etToday }),
    getLatestBoard: async () => ({ ...board, generatedAt: new Date().toISOString() }),
    buildBoard: async () => ({ board, source: 'fresh' }),
    getRatings: async () => ({ ratings }),
    getRankings: async () => ({ rankings: [] }),
  });
  return { ncaam, limits: limitsFor(tier), cards: [], chips: null, say: '' };
}

describe('college games on the board but not on today\'s slate', () => {
  it('labels every call with its day', async () => {
    const out = await runTool('get_cbb_picks', {}, ctx());
    const rows = [...out.recommended_picks, ...out.leans];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.day).toMatch(/^tomorrow \(/);
    expect(out.day).toBeUndefined();
    expect(out.day_rule).toMatch(/never "tonight"/);
  });

  it('breaks down tomorrow\'s game, not the team\'s finished one, when the question names both teams', async () => {
    for (const input of [{ team: 'Lamar', opponent: 'Oregon State' }, { team: 'Lamar at Oregon State' }, { team: 'Oregon State' }]) {
      const out = await runTool('get_cbb_game', input, ctx());
      expect(out.error).toBeUndefined();
      expect(out.game_id).toBe('cbb-301');
      expect(out.day).toMatch(/^tomorrow/);
    }
  });

  it('prefers the game still to come for a bare school name, and points at the other one', async () => {
    const out = await runTool('get_cbb_game', { team: 'Lamar' }, ctx());
    expect(out.game_id).toBe('cbb-301');
    expect(out.other_games_for_this_team).toMatch(/Lamar at Portland.*final: Lamar 79, Portland 88/);
    const past = await runTool('get_cbb_game', { team: 'Lamar', opponent: 'Portland' }, ctx());
    expect(past.game_id).toBe('cbb-300');
    expect(past.status).toBe('final');
  });

  it('shows tomorrow\'s calls as cards and shops tomorrow\'s prices', async () => {
    const c = ctx();
    const id = board.heroPicks[0].id;
    expect((await runTool('show_picks', { say: 'x', ids: [id] }, c)).shown).toEqual([id]);
    expect((await runTool('show_games', { say: 'x', game_ids: ['cbb-301'] }, c)).shown).toEqual(['cbb-301']);
    const prices = await runTool('shop_cbb_prices', { team: 'Lamar', opponent: 'Oregon State' }, c);
    expect(prices.error).toBeUndefined();
    expect(prices.day).toMatch(/^tomorrow/);
  });

  it('keeps today\'s slate to today, and offers tomorrow\'s when today is done', async () => {
    const today = await runTool('get_cbb_slate', {}, ctx());
    expect(today.division_one_games_today).toBe(1);
    expect(today.games.map((g) => g.game_id)).toEqual(['cbb-300']);
    expect(today.tomorrow_note).toMatch(/day "tomorrow"/);
    const next = await runTool('get_cbb_slate', { day: 'tomorrow' }, ctx());
    expect(next.games.map((g) => g.game_id)).toEqual(['cbb-301']);
  });

  it('lists a team\'s games today and tomorrow', async () => {
    const out = await runTool('get_cbb_team', { team: 'Lamar' }, ctx());
    expect(out.games.map((g) => g.game_id)).toEqual(['cbb-301', 'cbb-300']);
  });

  it('tells the model a miss says nothing about earlier answers', async () => {
    const out = await runTool('get_cbb_game', { team: 'Gonzaga' }, ctx());
    expect(out.error).toMatch(/today or tomorrow/);
    expect(out.error).toMatch(/do not call one wrong/);
    expect(HOUSE_RULES).toMatch(/Never say an earlier answer was wrong, made up or not in the data/);
    expect(HOUSE_RULES).toMatch(/Never count, add up or tally results yourself/);
  });
});

describe('tipped-off tally', () => {
  it('counts tonight\'s results in the tool so the model never does', async () => {
    const out = await runTool('get_cbb_picks', {}, ctx());
    expect(out.already_tipped_off).toHaveLength(2);
    expect(out.already_tipped_off_tally).toMatch(/^Recommended picks on today's games that have tipped off: 0 won, 2 lost\./);
  });

  it('splits picks and leans and counts games still going', () => {
    const row = (role, status, verdict) => ({ pick: { role }, game: { status }, status: { verdict } });
    expect(tally([row('pick', 'final', 'won'), row('pick', 'final', 'lost'), row('pick', 'live', 'ahead'), row('lean', 'final', 'push')]))
      .toMatch(/Recommended picks .*: 1 won, 1 lost, 1 still in play\. Leans .*: 0 won, 0 lost, 1 push\./);
    expect(tally([])).toBeUndefined();
  });
});

describe('tipDay', () => {
  it('names the Eastern day of a tip-off', () => {
    const now = Date.parse('2026-12-11T03:58:00Z'); // Thursday 10:58 PM ET
    expect(tipDay('2026-12-11T03:30:00Z', now)).toBe('today');
    expect(tipDay('2026-12-12T02:30:00Z', now)).toBe('tomorrow (Friday)');
    expect(tipDay('2026-12-13T00:00:00Z', now)).toBe('Saturday 2026-12-12');
    expect(tipDay(null, now)).toBeNull();
  });
});

describe('findCbbGames', () => {
  it('orders a school\'s games: live, then next to tip, then latest final', () => {
    const live = { ...friday, gameId: '302', status: 'live', startTime: earlierToday };
    expect(findCbbGames([thursday, friday, live], 'Lamar').map((h) => h.game.gameId)).toEqual(['302', '301', '300']);
    expect(findCbbGame([thursday, friday], 'Lamar', 'Gonzaga').opponentMissing).toBe(true);
  });
});

describe('ungroundedRecords', () => {
  it('flags a record the model counted itself', () => {
    expect(ungroundedRecords('Picks that tipped off tonight are 4-5.', ['{"already_tipped_off":[]}'])).toEqual(['4-5']);
  });

  it('passes records a tool wrote, as a record, a tally or a card', () => {
    expect(ungroundedRecords('Tonight: 4-5.', ['Recommended picks: 4 won, 5 lost, 1 still in play.'])).toEqual([]);
    expect(ungroundedRecords('Season 13-9.', ['{"rows":[{"label":"Season","won":13,"lost":9,"push":0}]}'])).toEqual([]);
    expect(ungroundedRecords('Duke is 5-2.', ['{"records":"Duke 5-2"}'])).toEqual([]);
  });

  it('ignores lines, dates, prices and the helpline', () => {
    expect(recordsIn('Lamar -1.5 at -120, 2026-12-10, 53-55%, call 1-800-GAMBLER.')).toEqual([]);
  });
});
