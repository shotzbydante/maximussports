import { describe, expect, it } from 'vitest';
import { instagramMediaInsights, instagramProfile, instagramRecentMedia } from './instagram.js';
import { xProfile, xRecentPosts } from './x.js';
import { collectSocialStats, engagementOf, instagramRow, xRow } from './stats.js';

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const now = new Date('2026-12-22T12:20:00Z');

function fakeDb(settings = {}, { postError = null } = {}) {
  const writes = [];
  return {
    writes,
    from(table) {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: true, time_zone: 'America/Los_Angeles', ...settings }, error: null }) }) }),
        upsert: async (rows, opts) => {
          writes.push({ table, rows, opts });
          return { error: table === 'social_post_stats' ? postError : null };
        },
        update: (rows) => ({ eq: () => ({ eq: async () => { writes.push({ table, rows, update: true }); return { error: null }; } }) }),
      };
    },
  };
}

function igFetcher({ insights = 'ok' } = {}) {
  const calls = [];
  const fetcher = async (url) => {
    const u = new URL(url);
    calls.push(u.pathname + u.search);
    if (u.pathname.endsWith('/insights')) {
      if (insights === 'denied') return json({ error: { message: '(#10) Application does not have permission for this action', code: 10 } }, 403);
      if (insights === 'no-views' && u.searchParams.get('metric').includes('views')) return json({ error: { message: '(#100) metric views is not supported', code: 100 } }, 400);
      return json({ data: u.searchParams.get('metric').split(',').map((name, i) => ({ name, period: 'lifetime', values: [{ value: (i + 1) * 10 }] })) });
    }
    if (u.pathname.endsWith('/media')) {
      return json({ data: [
        { id: '1', caption: 'Top 5 today\nmore', media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', permalink: 'https://www.instagram.com/p/a/', timestamp: '2026-12-21T18:01:03+0000', like_count: 12, comments_count: 3 },
        { id: '2', caption: 'A reel', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/b/', timestamp: '2026-12-20T18:00:00+0000', like_count: 40, comments_count: 0 },
      ] });
    }
    return json({ username: 'maximussports.ai', followers_count: 321, follows_count: 20, media_count: 88 });
  };
  return { fetcher, calls };
}

describe('instagram reads', () => {
  it('reads the profile, the recent posts and a post\'s insights', async () => {
    const { fetcher } = igFetcher();
    expect(await instagramProfile('IGtoken', '99', fetcher)).toEqual({ username: 'maximussports.ai', followers: 321, following: 20, posts: 88 });
    const media = await instagramRecentMedia('IGtoken', '99', 25, fetcher);
    expect(media.map((m) => [m.id, m.type, m.likes])).toEqual([['1', 'carousel', 12], ['2', 'reel', 40]]);
    expect(await instagramMediaInsights('IGtoken', '1', fetcher)).toEqual({ reach: 10, saved: 20, shares: 30, views: 40, total_interactions: 50 });
  });

  it('drops a metric the post does not support and keeps the rest', async () => {
    const { fetcher, calls } = igFetcher({ insights: 'no-views' });
    expect(await instagramMediaInsights('IGtoken', '1', fetcher)).toEqual({ reach: 10, saved: 20, shares: 30, total_interactions: 40 });
    expect(calls).toHaveLength(2);
  });

  it('stops at once when the token may not read insights', async () => {
    const { fetcher, calls } = igFetcher({ insights: 'denied' });
    await expect(instagramMediaInsights('IGtoken', '1', fetcher)).rejects.toThrow(/permission/);
    expect(calls).toHaveLength(1);
  });
});

describe('x reads', () => {
  it('reads follower counts and the newest posts', async () => {
    const seen = [];
    const fetcher = async (url) => {
      seen.push(String(url));
      if (String(url).includes('/users/me')) return json({ data: { id: '7', username: 'maximussportsai', public_metrics: { followers_count: 15, following_count: 4, tweet_count: 60 } } });
      return json({ data: [{ id: '500', text: 'Top 5 is up', created_at: '2026-12-21T18:01:10.000Z', public_metrics: { like_count: 2, reply_count: 1, retweet_count: 1, quote_count: 1, bookmark_count: 0, impression_count: 140 } }], meta: { result_count: 1 } });
    };
    expect(await xProfile('t', fetcher)).toMatchObject({ id: '7', followers: 15 });
    expect(await xRecentPosts('t', '7', 10, fetcher)).toEqual([{ id: '500', text: 'Top 5 is up', at: '2026-12-21T18:01:10.000Z', likes: 2, replies: 1, reposts: 2, bookmarks: 0, views: 140 }]);
    expect(seen[1]).toContain('max_results=10');
    expect(seen[1]).toContain('exclude=retweets%2Creplies');
  });

  it('treats an account with no posts as an empty list', async () => {
    expect(await xRecentPosts('t', '7', 10, async () => json({ meta: { result_count: 0 } }))).toEqual([]);
  });
});

describe('rows', () => {
  it('adds up engagement and leaves unknowns empty', () => {
    expect(engagementOf({ likes: 12, comments: 3, saves: null, shares: null })).toBe(15);
    expect(engagementOf({ likes: null, comments: null, saves: null, shares: null })).toBeNull();
    const ig = instagramRow({ id: '1', caption: 'Top 5 today\nmore', type: 'carousel', permalink: 'p', at: 't', likes: 12, comments: 3 }, { saved: 4, shares: 1, reach: 300 }, now);
    expect(ig).toMatchObject({ platform: 'instagram', post_ref: '1', caption: 'Top 5 today more', saves: 4, shares: 1, reach: 300, views: null, engagement: 20 });
    const x = xRow({ id: '500', text: 'Hi', at: 't', likes: 2, replies: 1, reposts: 2, bookmarks: 0, views: 140 }, 'maximussportsai', now);
    expect(x).toMatchObject({ platform: 'x', permalink: 'https://x.com/maximussportsai/status/500', engagement: 5, views: 140 });
  });

  it('never cuts an emoji in half: the caption of Dec 28 2026 stopped every Instagram save', () => {
    const caption = '🎯 Tarleton State -7.5 leads today\'s Top 4.\n\n🏀 West Florida at Tarleton State, 8:00 PM ET. Top Play: highest conviction, 56.1% win chance.\n\n📋 The board for Mon, Dec 28, ranked:';
    expect(caption.replace(/\s+/g, ' ').slice(0, 140).isWellFormed()).toBe(false);
    const row = instagramRow({ id: '1', caption, type: 'carousel' }, null, now);
    expect(row.caption.isWellFormed()).toBe(true);
    expect(Array.from(row.caption)).toHaveLength(140);
  });
});

describe('collectSocialStats', () => {
  it('keeps the reason on the day\'s row when the post numbers cannot be saved', async () => {
    const db = fakeDb({}, { postError: { message: 'invalid input syntax for type json' } });
    const report = await collectSocialStats({ db, now, fetcher: igFetcher().fetcher, credentials: async () => ({ accessToken: 'IGtoken', accountId: '99' }) });
    expect(report.instagram.problem).toMatch(/not saved: invalid input/);
    expect(db.writes.find((w) => w.update).rows.problem).toMatch(/not saved/);
  });

  it('saves Instagram even when insights are refused and X is not connected', async () => {
    const db = fakeDb();
    const { fetcher, calls } = igFetcher({ insights: 'denied' });
    const report = await collectSocialStats({ db, now, fetcher, credentials: async () => ({ accessToken: 'IGtoken', accountId: '99' }) });
    expect(report.day).toBe('2026-12-22');
    expect(report.instagram).toMatchObject({ followers: 321, posts: 2 });
    expect(report.instagram.problem).toMatch(/insights/i);
    expect(report.x).toMatchObject({ followers: null, posts: 0, problem: 'X is not connected.' });
    expect(calls.filter((c) => c.includes('/insights'))).toHaveLength(1);
    const account = db.writes.find((w) => w.table === 'social_account_stats' && w.rows.platform === 'instagram');
    expect(account.rows).toMatchObject({ day: '2026-12-22', followers: 321, posts_count: 88 });
    expect(account.opts).toEqual({ onConflict: 'platform,day' });
    const posts = db.writes.find((w) => w.table === 'social_post_stats');
    expect(posts.rows.map((r) => r.engagement)).toEqual([15, 40]);
  });

  it('pauses X reads when the credit is low', async () => {
    const db = fakeDb({ x_refresh_sealed: 'v1.x', x_balance: 0.4 });
    const report = await collectSocialStats({ db, now, fetcher: igFetcher().fetcher, credentials: async () => ({}) });
    expect(report.x.problem).toMatch(/credit/);
    expect(report.instagram.problem).toBe('Instagram is not connected.');
  });
});
