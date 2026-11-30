import { describe, it, expect } from 'vitest';
import { wallCopy } from './wallCopy.js';

describe('wallCopy', () => {
  it('names the game on a game page', () => {
    const c = wallCopy({ sport: 'nfl', pathname: '/nfl/games/raiders-at-browns' });
    expect(c.title).toBe('See the full Raiders at Browns breakdown');
    expect(c.button).toBe('Show me the full breakdown');
    expect(c.ask).toBe('Who do you like in Raiders at Browns?');
  });

  it('names the team on a team page', () => {
    const c = wallCopy({ sport: 'nfl', pathname: '/nfl/teams/bills' });
    expect(c.title).toBe('See everything on the Bills');
    expect(c.askLabel).toBe('Not ready? Ask about the Bills');
  });

  it('promises the board, not an email, on the picks board', () => {
    const c = wallCopy({ sport: 'nfl', pathname: '/nfl/insights' });
    expect(c.button).toBe('Show me the full board');
    expect(c.ask).toBe('What are your best bets this week?');
  });

  it('falls back to the section when it cannot name the page', () => {
    expect(wallCopy({ sport: 'nfl', pathname: '/nfl/games/nobody-at-nowhere' }).title).toBe('See the full NFL board');
    expect(wallCopy({ sport: 'nfl', pathname: '/nfl/games' }).button).toBe('Open the full page');
  });

  it('offers no chat question for the NBA and MLB, where chat has no data', () => {
    for (const sport of ['nba', 'mlb']) {
      const c = wallCopy({ sport, pathname: `/${sport}/games` });
      expect(c.ask).toBeNull();
      expect(c.title).toMatch(/^See the full/);
    }
  });

  it('names what is behind the wall on the college pages, with a college question', () => {
    expect(wallCopy({ sport: 'ncaam', pathname: '/ncaam/insights' })).toMatchObject({ title: 'See the call on every game', button: 'Show me the full board' });
    expect(wallCopy({ sport: 'ncaam', pathname: '/ncaam/games/401900001' }).ask).toBe('Break down this game');
    expect(wallCopy({ sport: 'ncaam', pathname: '/ncaam/games' }).ask).toMatch(/college basketball/);
    expect(wallCopy({ sport: 'ncaam', pathname: '/ncaam/teams/duke-blue-devils' }).ask).toBeNull();
  });
});
