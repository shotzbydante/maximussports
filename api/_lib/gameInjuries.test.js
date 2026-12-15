import { describe, it, expect } from 'vitest';
import { normalizeStatus, parseInjuries, summarize, slugFor } from './gameInjuries.js';
import { parseRss, scoreHeadline, rankHeadlines } from './gameNews.js';
import { newsTeam } from '../games/report.js';

const item = (name, status, typeName, extra = {}) => ({
  id: `${name}-1`, status, type: { name: typeName }, athlete: { displayName: name, position: { abbreviation: 'G' } },
  details: { type: 'Ankle', returnDate: '2026-12-20' }, shortComment: `${name} will not play Tuesday.`, date: '2026-12-15T17:00Z', ...extra,
});

const NBA_FEED = {
  injuries: [
    { id: '13', displayName: 'Los Angeles Lakers', injuries: [
      item('Day Player', 'Day-To-Day', 'INJURY_STATUS_DAYTODAY'),
      item('Out Player', 'Out', 'INJURY_STATUS_OUT'),
      item('Fine Player', 'Active', 'INJURY_STATUS_ACTIVE'),
    ] },
    { id: '2', displayName: 'Boston Celtics', injuries: [] },
    { id: '9999', displayName: 'Nobody', injuries: [item('X', 'Out', 'INJURY_STATUS_OUT')] },
  ],
};

describe('game injuries', () => {
  it('reads the NBA statuses, day-to-day included', () => {
    expect(normalizeStatus({ status: 'Day-To-Day' })).toBe('dayToDay');
    expect(normalizeStatus({ type: { name: 'INJURY_STATUS_OUT' } })).toBe('out');
    expect(normalizeStatus({ status: 'Out For Season' })).toBe('out');
    expect(normalizeStatus({ status: 'Active' })).toBeNull();
    expect(normalizeStatus({ status: 'Suspension' })).toBe('other');
  });

  it('keys the NBA report by our team slug, most severe first, and drops healthy players', () => {
    const { teams } = parseInjuries(NBA_FEED, 'nba');
    expect(Object.keys(teams).sort()).toEqual(['bos', 'lal']);
    expect(teams.lal.map((p) => p.name)).toEqual(['Out Player', 'Day Player']);
    expect(teams.lal[0]).toMatchObject({ status: 'out', statusLabel: 'Out', injury: 'Ankle', position: 'G' });
    expect(teams.bos).toEqual([]);
  });

  it('reads a game summary, where the team sits under `team`', () => {
    const { teams } = parseInjuries({ injuries: [{ team: { id: '13', displayName: 'Los Angeles Lakers' }, injuries: [item('A', 'Out', 'INJURY_STATUS_OUT')] }] }, 'nba');
    expect(teams.lal).toHaveLength(1);
  });

  it('keys a college team with no page here by its ESPN id', () => {
    expect(slugFor('ncaam', '2000', 'Zzz Not A Real School Wombats')).toBe('ncaa-2000');
  });

  it('counts who may miss the game and names up to four', () => {
    const list = parseInjuries(NBA_FEED, 'nba').teams.lal;
    const s = summarize(list);
    expect(s).toMatchObject({ out: 1, dayToDay: 1, gameWeek: 2, total: 2 });
    expect(s.players.map((p) => p.name)).toEqual(['Out Player', 'Day Player']);
    expect(summarize([]).gameWeek).toBe(0);
  });
});

const RSS = `<rss><channel>
<item><title>Lakers star ruled out vs Celtics with ankle injury - ESPN</title><link>https://news.google.com/a</link><pubDate>Tue, 15 Dec 2026 15:00:00 GMT</pubDate><source url="https://espn.com">ESPN</source></item>
<item><title>Lakers vs. Celtics prediction &amp; odds - CBS Sports</title><link>https://news.google.com/b</link><pubDate>Tue, 15 Dec 2026 12:00:00 GMT</pubDate><source url="https://cbssports.com">CBS Sports</source></item>
<item><title>Best Lakers Celtics parlay and promo code - Somewhere</title><link>https://news.google.com/c</link><pubDate>Tue, 15 Dec 2026 12:00:00 GMT</pubDate><source url="https://x.com">Somewhere</source></item>
<item><title>Dodgers sign pitcher - ESPN</title><link>https://news.google.com/d</link><pubDate>Tue, 15 Dec 2026 12:00:00 GMT</pubDate><source url="https://espn.com">ESPN</source></item>
<item><title>No link here - ESPN</title><link>javascript:alert(1)</link><pubDate>Tue, 15 Dec 2026 12:00:00 GMT</pubDate><source>ESPN</source></item>
</channel></rss>`;

describe('game news', () => {
  const now = Date.parse('2026-12-15T18:00:00Z');
  const ctx = { sport: 'nba', away: newsTeam('nba', 'lal'), home: newsTeam('nba', 'bos') };

  it('parses the feed, strips the source from the title and refuses a non-http link', () => {
    const items = parseRss(RSS);
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ title: 'Lakers star ruled out vs Celtics with ankle injury', source: 'ESPN' });
    expect(items[1].title).toBe('Lakers vs. Celtics prediction & odds');
  });

  it('puts injury news about both teams first and drops promos and other teams', () => {
    const ranked = rankHeadlines(parseRss(RSS), ctx, now);
    expect(ranked.map((h) => h.link)).toEqual(['https://news.google.com/a', 'https://news.google.com/b']);
    expect(ranked[0]).toMatchObject({ topic: 'injury', team: 'both' });
    expect(ranked[1].topic).toBe('preview');
  });

  it('drops trade talk, unknown sources on one team, and a second headline on the same story', () => {
    const at = '2026-12-15T15:00:00.000Z';
    const items = [
      { title: 'Hornets open to trade talks; will Lakers and Celtics swoop?', link: 'https://x/1', source: 'Yahoo Sports', publishedAt: at },
      { title: 'Celtics guard questionable with ankle sprain', link: 'https://x/2', source: 'randomblog.id', publishedAt: at },
      { title: 'Lakers send Luka Doncic on road trip with calf injury', link: 'https://x/3', source: 'ESPN', publishedAt: at },
      { title: 'Luka Doncic joins Lakers road trip despite calf injury', link: 'https://x/4', source: 'Yahoo Sports', publishedAt: at },
    ];
    expect(rankHeadlines(items, ctx, now).map((h) => h.link)).toEqual(['https://x/3']);
  });

  it('ignores a headline about neither team', () => {
    expect(scoreHeadline({ title: 'Knicks win again', source: 'ESPN', publishedAt: null }, ctx, now)).toBeNull();
  });

  it('searches by nickname for the pros and by school for college', () => {
    expect(newsTeam('nba', 'por')).toMatchObject({ search: 'Trail Blazers' });
    expect(newsTeam('nfl', 'zzz')).toBeNull();
    expect(newsTeam('ncaam', 'ncaa-2000', 'Wofford <b>')).toMatchObject({ search: 'Wofford b' });
  });
});
