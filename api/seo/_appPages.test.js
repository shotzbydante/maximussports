import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { week } from './_fixtures/nflWeek.js';
import { matchAppPage, needs, buildAppPage, injectPage, headHtml } from './_appPages.js';
import { NFL_TEAMS } from '../../src/sports/nfl/teams.js';

const root = path.resolve(__dirname, '../..');
const shell = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// What Vite writes: the script moves into <head>, the markers stay.
const builtShell = shell.replace(/\s*<script type="module" src="\/src\/main.jsx"><\/script>/, '')
  .replace('</head>', '<script type="module" crossorigin src="/assets/index-abc.js"></script></head>');

const standings = {
  teams: {
    seahawks: { slug: 'seahawks', games: 12, record: '9-3', standing: '1st in NFC West', divisionRank: 1, playoffSeed: 2, conference: 'NFC', streak: 'W3', pointsFor: 300, pointsAgainst: 220, pointDiff: 80, homeRecord: '5-1', roadRecord: '4-2', divisionRecord: '3-1' },
    '49ers': { slug: '49ers', games: 12, record: '7-5', standing: '2nd in NFC West', divisionRank: 2, conference: 'NFC' },
  },
};

describe('which paths are ours', () => {
  it('matches the app pages and their teams and games', () => {
    expect(matchAppPage('/nfl/teams/chiefs')).toEqual({ kind: 'nflTeam', slug: 'chiefs', path: '/nfl/teams/chiefs' });
    expect(matchAppPage('/NFL/Teams/Chiefs/')).toMatchObject({ kind: 'nflTeam', slug: 'chiefs' });
    expect(matchAppPage('/nba/teams/bos')).toMatchObject({ kind: 'nbaTeam' });
    expect(matchAppPage('/nfl/games/seahawks-at-49ers')).toMatchObject({ kind: 'nflGame', away: 'seahawks', home: '49ers' });
    expect(matchAppPage('/record')).toMatchObject({ kind: 'record' });
    for (const no of ['/settings', '/nfl/dashboard', '/nfl/teams/chiefs/roster', '/']) expect(matchAppPage(no)).toBeNull();
  });

  it('asks only for the data a page uses', () => {
    expect(needs(matchAppPage('/nfl/teams/chiefs'))).toEqual({ nflWeek: true, nflStandings: true, nbaStandings: false });
    expect(needs(matchAppPage('/mlb/teams/nyy'))).toEqual({ nflWeek: false, nflStandings: false, nbaStandings: false });
  });
});

describe('NFL team page', () => {
  const page = buildAppPage(matchAppPage('/nfl/teams/seahawks'), { nflWeek: week, nflStandings: standings });

  it('has its own title, description and canonical path', () => {
    expect(page.path).toBe('/nfl/teams/seahawks');
    expect(page.title).toMatch(/^Seattle Seahawks:/);
    expect(page.description).toContain('(9-3)');
    expect(page.description).toContain('vs the 49ers');
  });

  it('links this week’s game, the opponent and the division', () => {
    expect(page.body).toContain('href="/nfl/seahawks-vs-49ers-prediction"');
    expect(page.body).toContain('href="/nfl/teams/49ers"');
    expect(page.body).toContain('No. 2 seed in the NFC');
    expect(page.body).toContain('href="/nfl/teams/rams"');
  });

  it('describes the team in structured data', () => {
    const team = page.jsonLd.find((n) => n['@type'] === 'SportsTeam');
    expect(team).toMatchObject({ name: 'Seattle Seahawks', sport: 'American football', url: 'https://maximussports.ai/nfl/teams/seahawks' });
  });

  it('still says something without any data', () => {
    const bare = buildAppPage(matchAppPage('/nfl/teams/chiefs'), {});
    expect(bare.title).toMatch(/^Kansas City Chiefs:/);
    expect(bare.body).toContain('AFC West');
  });

  it('is null for a team that does not exist', () => {
    expect(buildAppPage(matchAppPage('/nfl/teams/nobody'), {})).toBeNull();
    expect(buildAppPage(matchAppPage('/nba/teams/nobody'), {})).toBeNull();
  });
});

describe('every page', () => {
  const paths = [
    '/nfl', '/nfl/insights', '/nfl/games', '/nfl/teams', '/nfl/news', '/nfl/season-model', '/nfl/ask', '/ask', '/record', '/max-heat',
    '/nba', '/nba/insights', '/nba/games', '/nba/teams', '/nba/news', '/nba/season-intel', '/nba/teams/bos',
    '/mlb', '/mlb/insights', '/mlb/games', '/mlb/teams', '/mlb/news', '/mlb/season-model', '/mlb/teams/nyy',
    '/nfl/games/seahawks-at-49ers',
    ...NFL_TEAMS.map((t) => `/nfl/teams/${t.slug}`),
  ];
  const pages = paths.map((p) => buildAppPage(matchAppPage(p), { nflWeek: week, nflStandings: standings }));

  it('has a title and description of its own', () => {
    for (const [i, p] of pages.entries()) {
      expect(p, paths[i]).toBeTruthy();
      expect(p.title.length, paths[i]).toBeLessThan(110);
      expect(p.description.length, paths[i]).toBeGreaterThan(60);
      expect(p.description.length, paths[i]).toBeLessThan(320);
    }
    // /ask and /nfl/ask are one page; every other page has a title no other page has.
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length - 1);
    expect(buildAppPage(matchAppPage('/ask'), {}).path).toBe('/nfl/ask');
  });

  it('never states picks beyond the public ones', () => {
    const board = buildAppPage(matchAppPage('/nfl/insights'), { nflWeek: week });
    const shown = (board.body.match(/Maximus pick:/g) || []).length;
    expect(shown).toBe(week.games.filter((g) => g.pick).length * 2);
  });
});

describe('the served HTML', () => {
  const page = buildAppPage(matchAppPage('/nfl/teams/seahawks'), { nflWeek: week, nflStandings: standings });

  it('replaces the head, drops the site-wide noscript and puts the summary in #root', () => {
    for (const s of [shell, builtShell]) {
      const html = injectPage(s, page);
      expect(html).toContain('<title>Seattle Seahawks: Record');
      expect(html).toContain('<link rel="canonical" href="https://maximussports.ai/nfl/teams/seahawks" data-mx-ssr="" />');
      expect(html).not.toContain('<noscript>');
      expect(html.match(/<title>/g)).toHaveLength(1);
      expect(html).toMatch(/<div id="root"><div class="boot-splash" aria-hidden="true"><\/div><style>[\s\S]*<main class="mx-pre">[\s\S]*<h1>Seattle Seahawks: record/);
      expect(html).toContain('"@type":"SportsTeam"');
    }
  });

  it('leaves a shell without markers alone', () => {
    expect(injectPage('<html><body>x</body></html>', page)).toBe('<html><body>x</body></html>');
  });

  it('escapes what it prints', () => {
    const head = headHtml({ path: '/x', title: 'A <b>"x"</b>', description: 'd</script>', jsonLd: [{ name: '</script><script>' }] });
    expect(head).not.toContain('<b>');
    expect(head).not.toContain('</script><script>');
  });
});
