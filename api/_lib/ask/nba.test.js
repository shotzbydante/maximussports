import { describe, it, expect } from 'vitest';
import { createNbaConnector, findNbaTeam, isNbaPickId, isNbaGameId, NBA_TOOL_DEFS, NBA_EXECUTORS, nickname } from './nba.js';
import { runTool, TOOL_DEFS } from './tools.js';
import { HOUSE_RULES, buildContext } from './agent.js';
import { cleanPage } from '../../ask/chat.js';
import { subjectTeam } from './follow.js';
import { limitsFor, TIERS } from './policy.js';

const soon = new Date(Date.now() + 3 * 3600e3).toISOString();
const past = new Date(Date.now() - 3600e3).toISOString();
const bos = { slug: 'bos', name: 'Boston Celtics', abbrev: 'BOS', record: '15-8', logo: 'x.png' };
const nyk = { slug: 'nyk', name: 'New York Knicks', abbrev: 'NYK', record: '14-9', logo: 'y.png' };
const lal = { slug: 'lal', name: 'Los Angeles Lakers', abbrev: 'LAL', record: '12-11' };
const den = { slug: 'den', name: 'Denver Nuggets', abbrev: 'DEN', record: '16-7' };

const g1 = {
  gameId: '501', status: 'upcoming', startTime: soon, teams: { away: { ...nyk }, home: { ...bos } },
  market: { pregameSpread: -4.5, pregameTotal: 224.5, moneyline: { home: -190, away: 160 }, booksCount: 9 }, gameState: {}, broadcast: { network: 'ESPN' },
};
const g2 = {
  gameId: '502', status: 'live', startTime: past, teams: { away: { ...lal, score: 60 }, home: { ...den, score: 50 } },
  market: { pregameSpread: -6.5, pregameTotal: 230.5 }, gameState: { periodLabel: 'Q3 6:00', period: 3 },
};

const pick = (over) => ({
  sport: 'nba', gameId: '501', matchup: { awayTeam: nyk, homeTeam: bos, startTime: soon },
  priceSource: 'Consensus (9 books)', conviction: { score: 40 }, ...over,
});
const hero = pick({ id: '501-spread-away', pickRole: 'hero', tier: 'tier3', market: { type: 'runline', line: 4.5, priceAmerican: -110 }, selection: { side: 'away', label: 'NYK +4.5' }, modelProb: 0.531, outcome: { prob: 0.531, driver: 'rest', why: 'Boston played last night and New York did not. Road teams in that spot covered 991 of 1,860 since 2007-08.' }, conviction: { score: 68 } });
const lean = pick({ id: '501-total-under', pickRole: 'tracking', market: { type: 'total', line: 224.5, priceAmerican: -108 }, selection: { side: 'under', label: 'Under 224.5' }, modelProb: 0.5, lowSignalReason: 'no_strong_signal', conviction: { score: 31 } });
const winner = pick({ id: '501-moneyline-home', pickRole: 'tracking', market: { type: 'moneyline', priceAmerican: -190 }, selection: { side: 'home', label: 'BOS -190' }, modelProb: 0.637, lowSignalReason: 'winner_only', conviction: { score: 30 } });
const board = {
  generatedAt: new Date().toISOString(),
  fullSlatePicks: [hero, lean, winner],
  startedPicks: [{ id: '502-spread-away', gameId: '502', market: 'runline', side: 'away', line: 6.5, price: -110, label: 'LAL +6.5', away: 'lal', home: 'den', startTime: past, why: 'Rest spot.' }],
};

const scorecards = [
  { slate_date: '2026-12-08', record: { won: 1, lost: 2, push: 0 }, by_market: { runline: { won: 1, lost: 0, push: 0 }, total: { won: 0, lost: 2, push: 0 } }, by_pick_role: { hero: { won: 0, lost: 1, push: 0 }, tracking: { won: 1, lost: 1, push: 0 } }, top_play_result: 'lost' },
  { slate_date: '2026-11-01', record: { won: 4, lost: 1, push: 0 }, by_market: { total: { won: 4, lost: 1, push: 0 } }, by_pick_role: { hero: { won: 3, lost: 0, push: 0 }, tracking: { won: 1, lost: 1, push: 0 } }, top_play_result: 'won' },
];

function ctx(over = {}, tier = TIERS.PRO) {
  const nba = createNbaConnector({
    getStoredBoard: async () => board,
    buildBoard: async () => { throw new Error('a fresh stored board must not be rebuilt'); },
    getScoreboard: async () => [g1, g2],
    enrich: async (games) => games,
    getStandings: async () => ({ teams: {
      bos: { wins: 15, losses: 8, record: '15-8', rank: 2, conference: 'Eastern', gb: 1, streak: 'W3', l10: '7-3' },
      nyk: { wins: 14, losses: 9, record: '14-9', rank: 3, conference: 'Eastern', gb: 2, streak: 'L1', l10: '6-4' },
      den: { wins: 16, losses: 7, record: '16-7', rank: 1, conference: 'Western', gb: '-', streak: 'W1', l10: '8-2' },
    } }),
    getScorecards: async () => scorecards,
    getHeadlines: async () => ({ headlines: [{ title: 'Knicks visit Boston', source: 'ESPN', link: 'https://espn.com/a', time: 'today' }] }),
    ...over,
  });
  return {
    connector: { picks: async () => { throw new Error('the NFL board must not be read for an NBA answer'); }, games: async () => { throw new Error('nfl'); } },
    nba, limits: limitsFor(tier), cards: [], chips: null, say: '',
  };
}

describe('Ask Maximus: NBA', () => {
  it('adds the NBA read tools without touching the others', () => {
    const names = TOOL_DEFS.map((t) => t.name);
    for (const d of NBA_TOOL_DEFS) { expect(names).toContain(d.name); expect(NBA_EXECUTORS[d.name]).toBeTypeOf('function'); }
    expect(names).toContain('get_cbb_picks');
    expect(names.filter((n) => n === 'get_picks')).toHaveLength(1);
    expect(TOOL_DEFS.find((t) => t.name === 'show_record').input_schema.properties.league.enum).toContain('nba');
  });

  it('finds teams the way people name them', () => {
    expect(findNbaTeam('Celtics').slug).toBe('bos');
    expect(findNbaTeam('the Knicks').slug).toBe('nyk');
    expect(findNbaTeam('OKC').slug).toBe('okc');
    expect(findNbaTeam('Trail Blazers').slug).toBe('por');
    expect(findNbaTeam('Denver').slug).toBe('den');
    expect(findNbaTeam('Duke')).toBeNull();
    expect(nickname('Portland Trail Blazers')).toBe('Trail Blazers');
  });

  it('returns recommended picks with win chance and reason, leans marked as leans', async () => {
    const out = await runTool('get_nba_picks', {}, ctx());
    expect(out.recommended_picks).toHaveLength(1);
    expect(out.recommended_picks[0]).toMatchObject({ id: 'nba-pick-501-spread-away', pick: 'NYK +4.5', price: '-110', status: 'recommended', win_chance: '53.1%', game: 'New York Knicks at Boston Celtics' });
    expect(out.recommended_picks[0].why).toMatch(/991 of 1,860/);
    expect(out.leans).toHaveLength(1);
    expect(out.leans[0].status).toMatch(/^lean/);
    expect(out.leans[0].win_chance).toBeNull();
    expect(out.recommended_picks[0].tier).toBe('tier 3 (Watch)');
    expect(out.recommended_picks[0].day).toMatch(/^(today|tomorrow)/);
    expect(out.leans[0].tier).toBeNull();
    expect(out.most_likely_winners).toBeUndefined();
    expect(out.already_tipped_off[0]).toMatchObject({ id: 'live-nba-pick-502-spread-away', game_status: 'live' });
  });

  it('lists the likeliest winner when asked about moneylines, never as a recommended pick', async () => {
    const out = await runTool('get_nba_picks', { market: 'moneyline' }, ctx());
    expect(out.recommended_picks).toHaveLength(0);
    expect(out.most_likely_winners[0]).toMatchObject({ pick: 'BOS -190', win_chance: '63.7%' });
    expect(out.most_likely_winners[0].status).toMatch(/not a recommended bet/);
  });

  it('holds back calls from a visitor with no account and says how many', async () => {
    const out = await runTool('get_nba_picks', {}, ctx({}, TIERS.GUEST));
    expect(out.recommended_picks).toHaveLength(1);
    expect(out.leans).toHaveLength(1);
    expect(out.account_note).toMatch(/1 more call across 1 game/);
    expect(out.already_tipped_off).toHaveLength(0);
  });

  it('breaks down a game with standings and the calls on it', async () => {
    const out = await runTool('get_nba_game', { team: 'Celtics' }, ctx());
    expect(out.game_id).toBe('nba-game-501');
    expect(out.spread).toBe('Boston Celtics -4.5');
    expect(out.standings[0]).toMatch(/New York Knicks: 14-9, No. 3 in the Eastern Conference/);
    expect(out.calls_on_this_game.map((c) => c.id)).toContain('nba-pick-501-spread-away');
    expect(out.not_available).toMatch(/injury/);
    expect((await runTool('get_nba_game', { team: 'Heat' }, ctx())).error).toMatch(/do not play today or tomorrow/);
  });

  it('gives standings and a team', async () => {
    const st = await runTool('get_nba_standings', { conference: 'East' }, ctx());
    expect(st.east[0]).toMatch(/^No. 2 Boston Celtics 15-8/);
    expect(st.west).toBeUndefined();
    const t = await runTool('get_nba_team', { team: 'Nuggets' }, ctx());
    expect(t.next_game.game).toBe('Los Angeles Lakers at Denver Nuggets');
  });

  it('reports the record by role and shows the record card', async () => {
    const out = await runTool('get_nba_record', {}, ctx());
    expect(out.recommended[0]).toMatchObject({ span: 'Season', record: '3-1' });
    expect(out.leans_and_tracked[0].record).toBe('2-2');
    const c = ctx();
    const shown = await runTool('show_record', { say: 'Here it is.', league: 'nba' }, c);
    expect(shown.shown).toEqual(['record-nba']);
    expect(c.cards[0]).toMatchObject({ type: 'record', league: 'nba' });
    expect(c.cards[0].rows[0]).toMatchObject({ label: 'Season', won: 3, lost: 1 });
  });

  it('shows NBA pick, game and news cards through the shared display tools', async () => {
    const c = ctx();
    expect(isNbaPickId('nba-pick-501-spread-away')).toBe(true);
    expect(isNbaPickId('live-nba-pick-502-spread-away')).toBe(true);
    expect(isNbaPickId('nba-news-1')).toBe(false);
    expect(isNbaGameId('nba-game-501')).toBe(true);
    const p = await runTool('show_picks', { say: 'x', ids: ['nba-pick-501-spread-away', 'live-nba-pick-502-spread-away'] }, c);
    expect(p.shown).toHaveLength(2);
    expect(c.cards[0]).toMatchObject({ league: 'nba', label: 'NYK +4.5', recommended: true, book: 'Consensus (9 books)' });
    expect(c.cards[1].standing).toBeTruthy();
    const games = await runTool('show_games', { say: 'x', game_ids: ['nba-game-501'] }, c);
    expect(games.shown).toEqual(['nba-game-501']);
    const news = await runTool('show_news', { say: 'x', ids: ['nba-news-1'] }, c);
    expect(news.shown).toBe(1);
  });

  it('sees tomorrow\'s games and calls, labelled by day, and filters by day', async () => {
    const etYmd = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const noonTomorrowEt = (() => { const d = new Date(`${etYmd(Date.now())}T17:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString(); })();
    const g3 = { gameId: '601', status: 'upcoming', startTime: noonTomorrowEt, teams: { away: { ...lal }, home: { ...bos } }, market: { pregameTotal: 231.5 }, gameState: {} };
    const asked = [];
    const tomorrowPick = pick({ id: '601-total-over', gameId: '601', matchup: { awayTeam: lal, homeTeam: bos, startTime: noonTomorrowEt }, pickRole: 'hero', tier: 'tier1', market: { type: 'total', line: 231.5, priceAmerican: -110 }, selection: { side: 'over', label: 'Over 231.5' }, modelProb: 0.6, conviction: { score: 80 } });
    const c = ctx({
      getStoredBoard: async () => ({ ...board, fullSlatePicks: [...board.fullSlatePicks, tomorrowPick] }),
      getScoreboard: async (day) => { asked.push(day); return asked.length === 1 ? [g1, g2] : [g3]; },
    });
    const slate = await runTool('get_nba_slate', {}, c);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toBe(etYmd(Date.parse(noonTomorrowEt)).replace(/-/g, ''));
    expect(slate.games.find((g) => g.game_id === 'nba-game-601').day).toMatch(/^tomorrow/);
    const tomorrow = await runTool('get_nba_picks', { day: 'tomorrow' }, c);
    expect(tomorrow.recommended_picks.map((p) => p.id)).toEqual(['nba-pick-601-total-over']);
    expect(tomorrow.recommended_picks[0].tier).toBe('tier 1 (Top Play)');
    const lakers = await runTool('get_nba_game', { team: 'Lakers', day: 'tomorrow' }, c);
    expect(lakers.game_id).toBe('nba-game-601');
  });

  it('says the NBA is unavailable without its connector', async () => {
    const out = await runTool('get_nba_picks', {}, { ...ctx(), nba: null });
    expect(out.error).toMatch(/NBA is not available/);
  });

  it('covers the NBA in the rules and the page context', () => {
    expect(HOUSE_RULES).toMatch(/You cover the NFL, the NBA and men's college basketball/);
    expect(HOUSE_RULES).not.toMatch(/other sports for now \(the NBA/);
    const page = cleanPage({ kind: 'team', league: 'nba', teams: ['bos'] });
    expect(page).toEqual({ league: 'nba', kind: 'team', teams: ['bos'], label: 'Boston Celtics' });
    expect(cleanPage({ kind: 'team', league: 'nba', teams: ['zzz'] }).teams).toEqual([]);
    const text = buildContext({ context: { page }, limits: limitsFor(TIERS.FREE) });
    expect(text).toMatch(/Boston Celtics NBA team page/);
    expect(text).toMatch(/is about the NBA/);
  });

  it('offers Follow for an NBA team page, never an NFL team with the same slug', () => {
    expect(subjectTeam({ page: { league: 'nba', kind: 'team', teams: ['mia'] } })).toMatchObject({ sport: 'nba', slug: 'mia' });
    expect(subjectTeam({ page: { league: 'nba', kind: 'picks', teams: [] }, text: 'Dolphins?' })).toBeNull();
  });
});
