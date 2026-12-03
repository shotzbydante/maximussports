import { describe, it, expect } from 'vitest';
import { digestModel, findExactGame, exactAts, hasTeamDigestContent, getSubject, renderHTML, renderText } from './pinnedTeamsAlerts.js';

const DUKE = { name: 'Duke Blue Devils', slug: 'duke-blue-devils' };
const MICH = { name: 'Michigan Wolverines', slug: 'michigan-wolverines' };
const PURDUE = { name: 'Purdue Boilermakers', slug: 'purdue-boilermakers' };
const scores = [
  { gameId: '1', homeTeam: 'Michigan State Spartans', awayTeam: 'Arizona State Sun Devils', gameStatus: 'Scheduled', startTime: '2026-12-04T00:00:00Z' },
  { gameId: '2', homeTeam: 'Duke Blue Devils', awayTeam: 'Kansas Jayhawks', gameStatus: 'Scheduled', startTime: '2026-12-04T02:00:00Z', network: 'ESPN', spread: 'DUKE -4.5', overUnder: 151.5 },
  { gameId: '3', homeTeam: 'Iowa Hawkeyes', awayTeam: 'Purdue Boilermakers', gameStatus: 'Final', homeScore: '70', awayScore: '81' },
];

describe('College Basketball Team Digest', () => {
  it('matches a team to its game on the whole name only', () => {
    expect(findExactGame(DUKE, scores)?.gameId).toBe('2');
    // Michigan does not play; Michigan State and the Sun Devils must not match.
    expect(findExactGame(MICH, scores)).toBeNull();
  });

  it('is sent only when a followed team plays', () => {
    expect(hasTeamDigestContent({ pinnedTeams: [MICH], scoresToday: scores })).toBe(false);
    expect(hasTeamDigestContent({ pinnedTeams: [], scoresToday: scores })).toBe(false);
    expect(hasTeamDigestContent({ pinnedTeams: [MICH, DUKE], scoresToday: scores })).toBe(true);
  });

  it('splits teams into playing and idle, from the team side', () => {
    const { playing, idle } = digestModel({ pinnedTeams: [DUKE, MICH, PURDUE], scoresToday: scores });
    expect(playing.map((x) => x.team.slug)).toEqual(['duke-blue-devils', 'purdue-boilermakers']);
    expect(idle).toEqual([MICH]);
    expect(playing[0]).toMatchObject({ isHome: true, opponent: 'Kansas Jayhawks' });
    expect(playing[1]).toMatchObject({ isHome: false, opponent: 'Iowa Hawkeyes' });
  });

  it('reads a record against the spread only from an exact match', () => {
    const leaders = { best: [{ slug: 'michigan-state-spartans', name: 'Michigan State Spartans', atsWins: 6, atsLosses: 1 }], worst: [{ slug: 'duke-blue-devils', atsWins: 2, atsLosses: 5 }] };
    expect(exactAts(MICH, leaders)).toBeNull();
    expect(exactAts(DUKE, leaders)).toEqual({ record: '2-5' });
  });

  it('writes the subject and the cards', () => {
    const data = { pinnedTeams: [DUKE, MICH, PURDUE], scoresToday: scores, unsubscribeUrl: 'https://maximussports.ai/api/email/unsubscribe?u=1' };
    expect(getSubject({ pinnedTeams: [DUKE], scoresToday: scores })).toMatch(/^Duke Blue Devils today: vs\. Kansas Jayhawks, /);
    expect(getSubject(data)).toBe('Your teams today: Duke Blue Devils, Purdue Boilermakers');
    const html = renderHTML(data);
    expect(html).toContain('2 of your teams play today.');
    expect(html).toContain('Won 81-70 at Iowa Hawkeyes');
    expect(html).toContain('DUKE -4.5');
    expect(html).toContain('Also following:');
    expect(html).toContain('/ncaam/teams/duke-blue-devils?utm_source=email');
    expect(html).toContain('utm_campaign=ncaam_team_digest');
    expect(html).toContain('Unsubscribe from College Basketball Team Digest');
    expect(html).not.toContain('Michigan State');
    expect(renderHTML({ ...data, isPro: true })).not.toContain('See Maximus Pro');
    expect(renderText(data)).toContain('Purdue Boilermakers: Won 81-70 at Iowa Hawkeyes');
  });
});
