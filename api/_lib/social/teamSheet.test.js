import { describe, expect, it } from 'vitest';
import { atsRecord, atsText, closingHomeSpread, completedGames, loadTeamSheet, teamFacts } from './teamSheet.js';

const sched = (teamId, games) => ({ events: games.map(([id, home, mine, theirs, done = true]) => ({
  id, seasonType: { type: 2 },
  competitions: [{ status: { type: { completed: done } }, competitors: [
    { id: teamId, homeAway: home ? 'home' : 'away', score: { value: mine, displayValue: String(mine) } },
    { id: '999', homeAway: home ? 'away' : 'home', score: { value: theirs, displayValue: String(theirs) } },
  ] }],
})) });
const summary = (homeLine) => ({ pickcenter: [{ provider: { name: 'DraftKings' }, spread: homeLine, pointSpread: { home: { close: { line: `${homeLine > 0 ? '+' : ''}${homeLine}` } } } }] });

describe('team sheet', () => {
  it('reads the closing home spread', () => {
    expect(closingHomeSpread(summary(-3.5))).toBe(-3.5);
    expect(closingHomeSpread({ pickcenter: [{ spread: 2 }] })).toBe(2);
    expect(closingHomeSpread({})).toBeNull();
  });

  it('grades ATS from each side of the line', () => {
    const games = completedGames(sched('11', [['a', true, 110, 100], ['b', false, 100, 104], ['c', true, 100, 103], ['d', true, 90, 80, false]]), '11');
    expect(games).toHaveLength(3);
    // a: home -3.5, won by 10 -> cover. b: away, home -6 -> we +6, lost by 4 -> cover. c: home -3, lost by 3 -> loss.
    const t = atsRecord(games, new Map([['a', -3.5], ['b', -6], ['c', -3]]));
    expect(t).toMatchObject({ w: 2, l: 1, p: 0, lined: 3, played: 3 });
    expect(atsText(t)).toBe('2-1');
    expect(atsText({ ...t, lined: 1 })).toBeNull();
  });

  it('reads standing, seed and AP rank', () => {
    const page = { team: { standingSummary: '3rd in Central Division', groups: { parent: { id: '5' } }, record: { items: [{ type: 'total', summary: '9-14', stats: [{ name: 'playoffSeed', value: 12 }] }] } } };
    expect(teamFacts('nba', page)).toEqual({ record: '9-14', standing: '3rd in Central Division', seed: '12th seed in the East' });
    expect(teamFacts('ncaam', { team: { rank: 7, standingSummary: '1st in Big East', record: { items: [{ type: 'total', summary: '8-1' }] } } }).seed).toBe('AP No. 7');
    expect(teamFacts('ncaam', { team: { rank: 99, record: { items: [] } } }).seed).toBeNull();
  });

  it('loads a sheet end to end with a fake ESPN', async () => {
    const fetcher = async (url) => {
      const body = url.includes('/schedule') ? sched('11', [['a', true, 110, 100], ['b', true, 100, 90]])
        : url.includes('summary') ? summary(-4)
          : { team: { standingSummary: '1st in Big East', rank: 3, record: { items: [{ type: 'total', summary: '8-1' }] } } };
      return { ok: true, json: async () => body };
    };
    const sheet = await loadTeamSheet('ncaam', 'basketball/mens-college-basketball', [{ id: '11', name: 'Marquette', logo: null, abbr: 'MARQ', color: '#003366' }], fetcher);
    // December, before league play: the standing shows just the conference.
    expect(sheet[0].standing).toBe(new Date().getUTCMonth() >= 10 ? 'Big East' : '1st in Big East');
    expect(sheet).toEqual([expect.objectContaining({ name: 'Marquette', record: '8-1', seed: 'AP No. 3', ats: '2-0' })]);
  });
});

describe('standingText', () => {
  it('drops the stray "Division" and the line when the seed says the same', async () => {
    const { standingText } = await import('./teamSheet.js');
    expect(standingText('nba', '14th in Eastern Conference Division', { seed: '14th seed in the East' })).toBeNull();
    expect(standingText('nba', '14th in Eastern Conference Division')).toBe('14th in Eastern Conference');
    expect(standingText('nba', '5th in Atlantic Division', { seed: '13th seed in the East' })).toBe('5th in Atlantic Division');
  });
  it('shows only the conference for college teams before league play', async () => {
    const { standingText } = await import('./teamSheet.js');
    expect(standingText('ncaam', '1st in MEAC', { confGames: 0 })).toBe('MEAC');
    expect(standingText('ncaam', '1st in Ivy', { now: new Date('2026-12-09T12:00:00Z') })).toBe('Ivy');
    expect(standingText('ncaam', '3rd in Big Ten', { now: new Date('2027-02-01T12:00:00Z') })).toBe('3rd in Big Ten');
    expect(standingText('ncaam', '3rd in Big Ten', { confGames: 4, now: new Date('2026-12-09T12:00:00Z') })).toBe('3rd in Big Ten');
  });
  it('names the conference seed for a team filed straight under its conference', async () => {
    const { teamFacts } = await import('./teamSheet.js');
    const f = teamFacts('nba', { team: { standingSummary: '14th in Eastern Conference Division', groups: { id: '5', isConference: true, parent: { id: '9' } }, record: { items: [{ type: 'total', summary: '5-16', stats: [{ name: 'playoffSeed', value: 14 }] }] } } });
    expect(f).toEqual({ record: '5-16', standing: null, seed: '14th seed in the East' });
  });
});
