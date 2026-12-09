import { describe, it, expect } from 'vitest';
import { pageContext, pagePayload, launcherAllowed, peekLine, starters, ideas } from './askContext.js';

describe('pageContext', () => {
  it('reads the game, team and picks pages', () => {
    expect(pageContext('/nfl/games/raiders-at-chiefs')).toEqual({ kind: 'game', teams: ['raiders', 'chiefs'], key: 'game:raiders-chiefs' });
    expect(pageContext('/nfl/games/49ers-at-bills/')).toMatchObject({ kind: 'game', teams: ['49ers', 'bills'] });
    expect(pageContext('/nfl/teams/lions')).toEqual({ kind: 'team', teams: ['lions'], key: 'team:lions' });
    expect(pageContext('/nfl/insights?tab=totals')).toMatchObject({ kind: 'picks' });
  });

  it('falls back to home for anything else, including teams that do not exist', () => {
    for (const p of ['/', '/nfl', '/nfl/games', '/nfl/games/unicorns-at-chiefs', '/nfl/teams/unicorns', '/nba/teams/lakers', undefined]) {
      expect(pageContext(p).kind).toBe('home');
    }
  });
});

describe('launcherAllowed', () => {
  it('lives on the home pages and the NFL section', () => {
    for (const p of ['/', '/nfl', '/nfl/insights', '/nfl/games/raiders-at-chiefs', '/nfl/teams/lions/']) expect(launcherAllowed(p)).toBe(true);
  });

  it('stays off sign-up, account, admin, other sports and its own full page', () => {
    for (const p of ['/settings', '/auth/callback', '/mlb/games', '/content-studio', '/ask', '/nfl/ask', '/nfl/ask/']) expect(launcherAllowed(p)).toBe(false);
  });
});

describe('peekLine', () => {
  it('names the game or team on its page', () => {
    expect(peekLine(pageContext('/nfl/games/raiders-at-chiefs'))).toEqual({ text: 'Raiders at Chiefs. Want my read?', question: 'Break down Raiders at Chiefs' });
    expect(peekLine(pageContext('/nfl/teams/lions')).question).toBe('How do the Lions look this week?');
  });

  it('says how many picks there are, with the right grammar, and never invents one', () => {
    const home = pageContext('/');
    expect(peekLine(home, { week: 'Week 13', picks: 3 }).text).toBe('I like 3 bets for Week 13. Want them?');
    expect(peekLine(home, { week: 'Week 13', picks: 1 }).text).toBe('I like 1 bet for Week 13. Want it?');
    expect(peekLine(home, { week: 'Week 13', picks: 0 }).text).toBe('Lines are up for Week 13. Ask me about any game.');
    expect(peekLine(home, {}).text).toBe('Lines are up for this week. Ask me about any game.');
    const picks = pageContext('/nfl/insights');
    expect(peekLine(picks, { week: 'Week 13', picks: 2 }).text).toBe('2 picks made the cut for Week 13. Ask me why.');
    expect(peekLine(picks, { picks: 0 }).question).toBe('Which games are closest to a pick?');
  });
});

describe('starters', () => {
  it('fits the page', () => {
    expect(starters(pageContext('/nfl/games/raiders-at-chiefs'))[0]).toBe('Break down Raiders at Chiefs');
    expect(starters(pageContext('/nfl/teams/lions'))).toEqual(['How do the Lions look this week?', 'Will the Lions make the playoffs?', 'Lions injury report', 'Latest Lions news']);
  });

  it('offers price shopping only to someone who has it', () => {
    const game = pageContext('/nfl/games/raiders-at-chiefs');
    expect(starters(game, { shopPrices: true })[3]).toBe('Which book has the best price?');
    expect(starters(game, { shopPrices: false })[3]).toBe('What is your pick on this game?');
  });

  it('uses a followed team on the home pages', () => {
    expect(starters(pageContext('/'), { followed: 'bills' })[1]).toBe('Break down the Bills game');
    expect(starters(pageContext('/'))[1]).toBe('Which game has the biggest mismatch?');
    expect(starters(pageContext('/'), { followed: 'not-a-team' })).toHaveLength(4);
  });

  it('keeps every starter short enough for one chip', () => {
    for (const p of ['/', '/nfl/insights', '/nfl/teams/buccaneers', '/nfl/games/commanders-at-buccaneers']) {
      for (const s of starters(pageContext(p), { shopPrices: true })) expect(s.length).toBeLessThanOrEqual(42);
    }
  });
});

describe('ideas', () => {
  it('names the team when one is known, and asks about the week when not', () => {
    const week = ideas(pageContext('/nfl'));
    const all = week.flatMap((s) => s.items);
    expect(week.length).toBeGreaterThanOrEqual(4);
    expect(new Set(all.map((i) => i.question)).size).toBe(all.length);
    expect(all.every((i) => i.emoji && i.title && i.sub && i.question.length <= 120)).toBe(true);
    expect(all.find((i) => i.emoji === '🧱').question).toMatch(/this week/);
    const mine = ideas(pageContext('/nfl'), { followed: 'chiefs' }).flatMap((s) => s.items);
    expect(mine.find((i) => i.emoji === '🧱').question).toMatch(/the .+ game/);
  });

  it('marks book shopping as Pro only for those without it', () => {
    const shop = (o) => ideas(pageContext('/nfl'), o).flatMap((s) => s.items).find((i) => i.emoji === '🛒');
    expect(shop({}).pro).toBe(true);
    expect(shop({ shopPrices: true }).pro).toBe(false);
  });
});

describe('pagePayload', () => {
  it('tells the server a college page is a college page', () => {
    expect(pagePayload(pageContext('/ncaam'))).toEqual({ kind: 'home', teams: [], league: 'ncaam' });
    expect(pagePayload(pageContext('/ncaam/insights'))).toMatchObject({ kind: 'picks', league: 'ncaam' });
    expect(pagePayload(pageContext('/ncaam/games/401820123'))).toEqual({ kind: 'game', teams: [], league: 'ncaam', gameId: '401820123' });
  });

  it('sends an NFL page as before, with no league', () => {
    expect(pagePayload(pageContext('/nfl/games/raiders-at-chiefs'))).toEqual({ kind: 'game', teams: ['raiders', 'chiefs'] });
  });

  it('starts a college page with college questions only', () => {
    for (const p of ['/ncaam', '/ncaam/games', '/ncaam/insights', '/ncaam/games/401820123']) {
      expect(starters(pageContext(p)).join(' ')).not.toMatch(/NFL/);
    }
  });
});

describe('the ATS angle', () => {
  it('reads an ATS campaign or topic from the link, and nothing else', async () => {
    const { angleFor } = await import('./askContext.js');
    expect(angleFor('?utm_source=instagram&utm_campaign=week12_ats_carousel')).toBe('ats');
    expect(angleFor('?topic=ats')).toBe('ats');
    expect(angleFor('?utm_campaign=ats')).toBe('ats');
    expect(angleFor('?utm_campaign=vegas_raiders_carousel')).toBeNull();
    expect(angleFor('?utm_campaign=stats_reel')).toBeNull();
    expect(angleFor('')).toBeNull();
  });

  it('opens the chat page on ATS questions, and leaves team and game pages alone', () => {
    const home = pageContext('/ask');
    expect(starters(home, { angle: 'ats' })).toContain('Which college basketball teams cover the most?');
    expect(starters(pageContext('/ncaam'), { angle: 'ats' })[0]).toBe('Which college basketball teams cover the spread most?');
    expect(starters(home)[0]).toBe('What are your best bets this week?');
    expect(starters(pageContext('/nfl/teams/chiefs'), { angle: 'ats' })[0]).toBe('How do the Chiefs look this week?');
  });

  it('lists ATS questions on the ideas page', () => {
    const titles = ideas(pageContext('/ask')).map((s) => s.title);
    expect(titles).toContain('Against the spread');
  });
});

describe('NBA pages', () => {
  it('reads NBA pages as NBA context and offers NBA starters', async () => {
    const { pageContext, pagePayload, launcherAllowed, starters, ideas, peekLine } = await import('./askContext.js');
    expect(launcherAllowed('/nba')).toBe(true);
    expect(launcherAllowed('/nba/insights')).toBe(true);
    const team = pageContext('/nba/teams/bos');
    expect(team).toMatchObject({ league: 'nba', kind: 'team', teams: ['bos'] });
    expect(pagePayload(team)).toEqual({ kind: 'team', teams: ['bos'], league: 'nba' });
    expect(starters(team)[0]).toBe('How do the Celtics look tonight?');
    expect(pageContext('/nba/insights')).toMatchObject({ league: 'nba', kind: 'picks' });
    expect(starters(pageContext('/nba'))[0]).toMatch(/NBA bets tonight/);
    expect(ideas(pageContext('/nba'))[0].title).toMatch(/NBA/);
    expect(peekLine(pageContext('/nba/insights')).question).toMatch(/NBA/);
    expect(pageContext('/nba/teams/zzz')).toMatchObject({ league: 'nba', kind: 'home' });
  });
});
