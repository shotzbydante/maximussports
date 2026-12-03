import { describe, it, expect } from 'vitest';
import { buildNflTeamHub } from './teamHub.js';
import { fakeConnector, FREE, GUEST } from './ask/fixtures.js';

describe('buildNflTeamHub', () => {
  it('fills a followed team from the same sources as the NFL pages', async () => {
    const { connector } = fakeConnector();
    const { teams, week } = await buildNflTeamHub(['chiefs'], { connector, limits: FREE() });
    expect(week).toBe(12);
    const kc = teams[0];
    expect(kc).toMatchObject({ sport: 'nfl', slug: 'chiefs', nickname: 'Chiefs', record: '9-2' });
    expect(kc.standing).toMatchObject({ division: 'AFC West', rank: 1, seed: 1, streak: 'W4' });
    expect(kc.ats).toMatchObject({ record: '5-6', coverPct: 46, avgCover: -1.2, last5: ['L', 'L', 'W', 'L', 'W'], note: 'Wins more often than it covers', throughWeek: 12 });
    // Raiders at Chiefs: the Chiefs are home and laying three.
    expect(kc.game).toMatchObject({ isHome: true, spread: -3, total: 44.5, opponent: { slug: 'raiders' } });
    expect(kc.injuries).toMatchObject({ out: 1, players: [{ name: 'Test Tackle', position: 'OT', status: 'Out' }] });
    expect(kc.news).toHaveLength(2);
    expect(kc.news[0]).toMatchObject({ source: 'ESPN', url: 'https://example.com/a' });
  });

  it('gives the away team its own side of the spread', async () => {
    const { connector } = fakeConnector();
    const { teams } = await buildNflTeamHub(['raiders'], { connector, limits: FREE() });
    expect(teams[0].game).toMatchObject({ isHome: false, spread: 3, opponent: { slug: 'chiefs' } });
    expect(teams[0].ats.note).toBe('Covers more often than it wins');
  });

  it('shows an account the call on its team\'s game', async () => {
    const { connector, board } = fakeConnector();
    const { teams } = await buildNflTeamHub(['chiefs'], { connector, limits: FREE() });
    const pick = teams[0].pick;
    expect(pick).toMatchObject({ type: 'pick', gameId: teams[0].game.gameId });
    const ids = [...(board.heroPicks || []), ...(board.fullSlatePicks || []), ...(board.trackingPicks || [])].map((p) => p.id);
    expect(ids).toContain(pick.id);
  });

  it('never shows a guest a call the signed-out picks page withholds', async () => {
    const { connector } = fakeConnector();
    const limits = GUEST();
    const { teams } = await buildNflTeamHub(['chiefs', '49ers', 'bears'], { connector, limits });
    const { openPickIds } = await import('./ask/policy.js');
    const { board } = await connector.picks();
    const { open } = openPickIds(board, limits);
    for (const t of teams) if (t.pick) expect(open.has(t.pick.id)).toBe(true);
  });

  it('drops unknown teams and survives a source that is down', async () => {
    const { connector } = fakeConnector({
      ats: async () => { throw new Error('down'); },
      news: async () => { throw new Error('down'); },
      injuries: async () => null,
    });
    const { teams } = await buildNflTeamHub(['chiefs', 'not-a-team', 'chiefs'], { connector, limits: FREE() });
    expect(teams).toHaveLength(1);
    expect(teams[0]).toMatchObject({ ats: null, news: [], injuries: null, record: '9-2' });
  });

  it('keeps a headline only when it links out over https', async () => {
    const { connector } = fakeConnector({
      news: async () => ({ headlines: [{ title: 'x', url: 'javascript:alert(1)' }, { title: 'ok', source: 'AP', url: 'https://example.com/ok' }] }),
    });
    const { teams } = await buildNflTeamHub(['chiefs'], { connector, limits: FREE() });
    expect(teams[0].news).toEqual([{ title: 'ok', source: 'AP', time: null, url: 'https://example.com/ok' }]);
  });
});
