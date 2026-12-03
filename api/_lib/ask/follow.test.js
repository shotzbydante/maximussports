import { describe, it, expect } from 'vitest';
import { followOffer, subjectTeam, nflTeamsNamed, followsBySport, followsLine } from './follow.js';
import { buildContext } from './agent.js';
import { cardLine } from './cards.js';
import { TIERS } from './policy.js';

const teamCard = (slug) => ({ type: 'team', id: `team-${slug}`, team: { slug } });

describe('nflTeamsNamed', () => {
  it('finds nicknames as whole words', () => {
    expect(nflTeamsNamed('Break down the 49ers game')).toEqual(['49ers']);
    expect(nflTeamsNamed('are the Chiefs covering?')).toEqual(['chiefs']);
    expect(nflTeamsNamed('who bills the most')).toEqual(['bills']);
    expect(nflTeamsNamed('best bets this week?')).toEqual([]);
    expect(nflTeamsNamed('Chiefs or Bills?').sort()).toEqual(['bills', 'chiefs']);
  });
});

describe('subjectTeam', () => {
  it('prefers the one team card shown', () => {
    expect(subjectTeam({ cards: [teamCard('eagles')], text: 'Chiefs?' })).toMatchObject({ sport: 'nfl', slug: 'eagles', name: 'Eagles' });
  });
  it('uses the team page it was opened from', () => {
    expect(subjectTeam({ page: { kind: 'team', teams: ['lions'] }, text: 'thoughts?' })).toMatchObject({ sport: 'nfl', slug: 'lions' });
    expect(subjectTeam({ page: { league: 'ncaam', kind: 'team', teams: ['duke-blue-devils'] }, text: 'thoughts?' })).toMatchObject({ sport: 'ncaam', name: 'Duke' });
  });
  it('is nobody when two teams are in play', () => {
    expect(subjectTeam({ page: { kind: 'game', teams: ['jets', 'bills'] }, text: 'who wins?' })).toBeNull();
    expect(subjectTeam({ text: 'Chiefs or Bills?' })).toBeNull();
    expect(subjectTeam({ cards: [teamCard('jets'), teamCard('bills')], text: '' })).toBeNull();
  });
});

describe('followOffer', () => {
  it('offers the team an answer is about', () => {
    expect(followOffer({ text: 'How are the Chiefs against the spread?' })).toEqual({
      type: 'follow', id: 'follow-nfl-chiefs', sport: 'nfl', slug: 'chiefs', name: 'Chiefs', first: true,
    });
  });
  it('does not offer a team they already follow', () => {
    expect(followOffer({ text: 'Chiefs?', followed: ['chiefs'] })).toBeNull();
    expect(followOffer({ text: 'Chiefs?', followed: ['nyy'] })).toMatchObject({ slug: 'chiefs', first: false });
  });
  it('offers once in a conversation', () => {
    const history = [{ role: 'assistant', text: 'x', cards: [{ type: 'follow', id: 'follow-nfl-jets' }] }];
    expect(followOffer({ text: 'Chiefs?', history })).toBeNull();
  });
  it('never sells to someone in distress, and stays quiet on open questions', () => {
    expect(followOffer({ text: 'I lost everything on the Chiefs', distress: true })).toBeNull();
    expect(followOffer({ text: 'best bets?' })).toBeNull();
  });
});

describe('what the model is told', () => {
  it('names follows in every sport', () => {
    const by = followsBySport(['chiefs', 'nba:bos', 'bos', 'duke-blue-devils', 'zzz']);
    expect(by).toEqual({ nfl: ['Chiefs'], nba: ['Celtics'], ncaam: ['Duke'], mlb: ['Boston Red Sox'] });
    expect(followsLine(by)).toBe('Chiefs (NFL); Celtics (NBA); Duke (college basketball); Boston Red Sox (MLB)');
  });
  it('says so when they follow nobody', () => {
    const limits = { tier: TIERS.FREE };
    expect(buildContext({ context: { follows: {}, signedIn: true }, limits })).toContain('They follow no teams yet.');
    expect(buildContext({ context: { follows: {}, signedIn: false }, limits: { tier: TIERS.GUEST } })).toContain('following needs a free account');
    expect(buildContext({ context: { follows: followsBySport(['nba:bos']) }, limits })).toContain('They follow: Celtics (NBA).');
  });
  it('remembers the offer in the history line', () => {
    expect(cardLine({ type: 'follow', name: 'Chiefs' })).toBe('The page offered a Follow button for the Chiefs.');
  });
});
