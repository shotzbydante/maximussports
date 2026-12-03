import { describe, it, expect } from 'vitest';
import { teamCard, teamCardLines, teamCardText, followPrompt, proBand, proBandText, askLine, otherTeamsLine } from './blocks.js';
import { buildNflTeamHub } from '../../api/_lib/teamHub.js';
import { fakeConnector, FREE } from '../../api/_lib/ask/fixtures.js';
import { splitFollows, buildFollowedNflTeams, teamsForReader } from '../../api/_lib/emailTeams.js';
import { buildDailyBrief } from './dailyBrief/model.js';
import { input } from './dailyBrief/fixture.nov23.js';
import { renderHTML as renderBrief, renderText as renderBriefText } from './templates/theDailyBrief.js';
import { findVoiceIssues } from '../features/contentStudio/voice.js';

const hubTeam = async (slug) => (await buildNflTeamHub([slug], { connector: fakeConnector().connector, limits: FREE() })).teams[0];

describe('the followed-team card', () => {
  it('says what the app card says and links to the team page', async () => {
    const kc = await hubTeam('chiefs');
    const l = teamCardLines(kc);
    expect(l.meta).toBe('9-2 · 5-6 against the spread');
    expect(l.game).toMatch(/^vs the (Las Vegas )?Raiders, .* ET\. KC -3, total 44\.5$/);
    expect(l.injury).toMatch(/^Test Tackle \(OT\) is out/);
    const html = teamCard(kc, { campaign: 'daily_brief' });
    expect(html).toContain('https://maximussports.ai/nfl/teams/chiefs?utm_source=email&utm_medium=email&utm_campaign=daily_brief&utm_content=your_teams');
    expect(html).toContain('Open the Chiefs page');
    expect(html).toContain('teamlogos/nfl/500/kc.png');
    expect(html).not.toMatch(/undefined|NaN|\[object/);
    expect(teamCardText(kc)).toContain('Kansas City Chiefs (9-2 · 5-6 against the spread)');
  });

  it('leaves out what it does not know', () => {
    const bare = { slug: 'bears', name: 'Chicago Bears', nickname: 'Bears', abbrev: 'CHI', record: null, ats: null, bye: true, game: null, pick: null, edges: [], injuries: null, news: [] };
    const l = teamCardLines(bare);
    expect(l).toMatchObject({ meta: '', game: 'Bye week.', call: null, injury: '', edge: '', news: null });
    expect(teamCard(bare)).not.toMatch(/Injuries:|News:|undefined/);
  });

  it('reports a finished game as a result, with no call', async () => {
    const kc = await hubTeam('chiefs');
    const done = { ...kc, game: { ...kc.game, status: 'final', score: { us: 27, them: 20 } } };
    expect(teamCardLines(done)).toMatchObject({ game: expect.stringMatching(/^Beat the (Las Vegas )?Raiders 27-20\.$/), call: null });
  });
});

describe('follows per reader', () => {
  it('splits NFL follows from the rest, and names the rest', () => {
    const { nfl, other } = splitFollows(['chiefs', 'nba:bos', 'duke-blue-devils', 'not-a-team', 'chiefs']);
    expect(nfl).toEqual(['chiefs']);
    expect(other.map((t) => [t.sport, t.path])).toEqual([['nba', '/nba/teams/bos'], ['ncaam', '/ncaam/teams/duke-blue-devils']]);
    expect(otherTeamsLine(other, { campaign: 'daily_brief' })).toContain('Boston Celtics');
  });

  it('builds each followed team once and hands a reader at most three cards', async () => {
    const { connector } = fakeConnector();
    const cards = await buildFollowedNflTeams(['chiefs', 'raiders', '49ers', 'bears', 'chiefs'], { connector, limits: FREE() });
    expect(cards.size).toBe(4);
    const mine = teamsForReader(['chiefs', 'raiders', '49ers', 'bears', 'nba:lal'], cards);
    expect(mine.myTeams.map((t) => t.slug)).toEqual(['chiefs', 'raiders', '49ers']);
    expect(mine.myTeamsTotal).toBe(4);
    expect(mine.otherTeams).toHaveLength(1);
  });

  it('goes out without cards when the sources are down', async () => {
    const cards = await buildFollowedNflTeams(['chiefs'], { connector: null });
    expect(teamsForReader(['chiefs'], cards)).toMatchObject({ myTeams: [], nflSlugs: ['chiefs'] });
  });
});

describe('shared pitches', () => {
  it('never shows Pro readers the Pro band', () => {
    expect(proBand({ isPro: true })).toBe('');
    expect(proBandText({ isPro: true })).toBe('');
  });
  it('leads with teams for a follower and picks otherwise, same price everywhere', () => {
    expect(proBand({ lead: 'teams', campaign: 'daily_brief' })).toMatch(/No limit on the teams you follow[\s\S]*\$7\.99 a month[\s\S]*utm_content=pro_band_teams/);
    expect(proBand({ lead: 'picks' })).toMatch(/the moment it locks[\s\S]*\$7\.99 a month/);
  });
  it('promises nothing Pro does not include today', () => {
    expect(proBand({ lead: 'teams' }) + proBand({ lead: 'picks' })).not.toMatch(/injury alert|line alert|line and injury/i);
  });
  it('offers six teams to follow and a way to all of them', () => {
    const html = followPrompt({ campaign: 'nfl_picks' });
    expect((html.match(/follow_prompt_logo/g) || []).length).toBe(6);
    expect(html).toContain('https://maximussports.ai/nfl/teams?utm_source=email&amp;utm_medium=email&amp;utm_campaign=nfl_picks&amp;utm_content=follow_prompt"');
  });
  it('opens Ask Maximus with a question', () => {
    expect(askLine({ campaign: 'daily_brief', question: 'Who has the edge?' })).toMatch(/Who has the edge\?[\s\S]*\/ask\?utm_source=email/);
  });
});

describe('the rebuilt Daily Brief', () => {
  const dailyBrief = buildDailyBrief(input);

  it('asks a reader with no teams to follow one', () => {
    const html = renderBrief({ dailyBrief });
    expect(html).toContain('Follow your team');
    expect(html).toContain('pro_band_picks');
    expect(renderBriefText({ dailyBrief })).toContain('Follow your team');
  });

  it('shows a follower their cards and the team-led Pro pitch, and Pro readers no pitch', async () => {
    const myTeams = [await hubTeam('chiefs')];
    const html = renderBrief({ dailyBrief, myTeams, myTeamsTotal: 1 });
    expect(html).toContain('Your team');
    expect(html).toContain('Open the Chiefs page');
    expect(html).not.toContain('Follow your team');
    expect(html).toContain('pro_band_teams');
    expect(renderBrief({ dailyBrief, myTeams, isPro: true })).not.toContain('pro_band');
  });

  it('puts what is next above yesterday, and links out instead of listing every game', () => {
    const html = renderBrief({ dailyBrief });
    expect(html.indexOf('Tonight in the NFL')).toBeGreaterThan(0);
    expect(html.indexOf('Tonight in the NFL')).toBeLessThan(html.indexOf('Our calls, graded'));
    expect(html).toMatch(/All \d+ games, every call graded/);
    expect(html).not.toContain('Every other game');
    expect(html).not.toMatch(/undefined|NaN|\[object/);
  });

  it('keeps the house voice', () => {
    expect(findVoiceIssues(renderBriefText({ dailyBrief }))).toEqual([]);
  });
});
