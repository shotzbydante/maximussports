/**
 * Daily social numbers for the owner's report: follower counts and how each
 * recent post did, on Instagram and X. Read-only on both networks; nothing is
 * posted. One snapshot a day:
 *
 *   social_account_stats  one row per network per Pacific day (followers over time)
 *   social_post_stats     one row per post, refreshed while the post is recent
 *
 * Each network is collected on its own, so a problem with one (a token without
 * the insights permission, no X credit) never blocks the other; the reason is
 * kept on that day's account row.
 */
import { getInstagramCredentials } from '../instagramAuth.js';
import { instagramMediaInsights, instagramProfile, instagramRecentMedia } from './instagram.js';
import { xPostUrl, xProfile, xRecentPosts } from './x.js';
import { localDate } from './clock.js';
import { readSettings, xAccessToken } from './store.js';

export const IG_POSTS = 25;
export const X_POSTS = 10;
/** X reads are billed; below this balance the credit is kept for posting. */
export const X_MIN_BALANCE = 1;

/** Cut by character, not by UTF-16 unit: half an emoji is not valid JSON, and Postgres then refuses the whole batch. */
const firstLine = (t) => Array.from(String(t ?? '').replace(/\s+/g, ' ').trim()).slice(0, 140).join('');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Likes + comments + saves + shares (reposts and bookmarks on X); null when nothing is known. */
export function engagementOf(p) {
  const parts = [p.likes, p.comments, p.saves, p.shares].map(num);
  return parts.every((v) => v === null) ? null : parts.reduce((a, v) => a + (v ?? 0), 0);
}

export function instagramRow(m, insights, now) {
  const row = {
    platform: 'instagram', post_ref: m.id, permalink: m.permalink, posted_at: m.at, media_type: m.type, caption: firstLine(m.caption),
    likes: num(m.likes), comments: num(m.comments), saves: num(insights?.saved), shares: num(insights?.shares),
    reach: num(insights?.reach), views: num(insights?.views), captured_at: now.toISOString(),
  };
  return { ...row, engagement: engagementOf(row) };
}

export function xRow(t, username, now) {
  const row = {
    platform: 'x', post_ref: t.id, permalink: username ? xPostUrl(username, t.id) : null, posted_at: t.at, media_type: 'post', caption: firstLine(t.text),
    likes: num(t.likes), comments: num(t.replies), saves: num(t.bookmarks), shares: num(t.reposts),
    reach: null, views: num(t.views), captured_at: now.toISOString(),
  };
  return { ...row, engagement: engagementOf(row) };
}

async function collectInstagram({ fetcher, now, creds }) {
  if (!creds?.accessToken || !creds?.accountId) return { account: null, posts: [], problem: 'Instagram is not connected.' };
  const profile = await instagramProfile(creds.accessToken, creds.accountId, fetcher);
  const media = await instagramRecentMedia(creds.accessToken, creds.accountId, IG_POSTS, fetcher);
  const posts = [];
  let problem = null;
  let insightsOff = false;
  for (const m of media) {
    let insights = null;
    if (!insightsOff) {
      try {
        insights = await instagramMediaInsights(creds.accessToken, m.id, fetcher);
      } catch (e) {
        problem = `Post insights (reach, saves, shares) were refused: ${String(e?.message ?? e).slice(0, 200)}`;
        // A permission or token refusal will repeat for every post: stop asking.
        if (e?.status === 401 || [10, 190, 200].includes(e?.code) || e?.rateLimited) insightsOff = true;
      }
    }
    posts.push(instagramRow(m, insights, now));
  }
  return { account: { followers: profile.followers, following: profile.following, posts_count: profile.posts, username: profile.username }, posts, problem };
}

async function collectX({ db, fetcher, now, settings }) {
  if (!settings?.x_refresh_sealed) return { account: null, posts: [], problem: 'X is not connected.' };
  if (typeof settings.x_balance === 'number' && settings.x_balance < X_MIN_BALANCE) {
    return { account: null, posts: [], problem: `X credit is under $${X_MIN_BALANCE}; reads are paused so posting keeps working.` };
  }
  const token = await xAccessToken(db, settings, now);
  const profile = await xProfile(token, fetcher);
  let posts = [];
  let problem = null;
  try {
    posts = (await xRecentPosts(token, profile.id, X_POSTS, fetcher)).map((t) => xRow(t, profile.username, now));
  } catch (e) {
    problem = `Post counts were refused: ${String(e?.message ?? e).slice(0, 200)}`;
  }
  return { account: { followers: profile.followers, following: profile.following, posts_count: profile.posts, username: profile.username }, posts, problem };
}

/**
 * Takes today's snapshot and saves it. Safe to run more than once a day: the
 * day's rows are replaced, not added to.
 */
export async function collectSocialStats({ db, now = new Date(), fetcher = fetch, log = () => {}, credentials = getInstagramCredentials } = {}) {
  const settings = await readSettings(db);
  const day = localDate(now, settings.time_zone || 'America/Los_Angeles');
  const report = { day };
  const jobs = {
    instagram: async () => collectInstagram({ fetcher, now, creds: await credentials() }),
    x: () => collectX({ db, fetcher, now, settings }),
  };
  for (const [platform, run] of Object.entries(jobs)) {
    let got;
    try {
      got = await run();
    } catch (e) {
      got = { account: null, posts: [], problem: String(e?.message ?? e).slice(0, 300) };
    }
    const { error: accountError } = await db.from('social_account_stats').upsert({
      platform, day, username: got.account?.username ?? null, followers: got.account?.followers ?? null, following: got.account?.following ?? null,
      posts_count: got.account?.posts_count ?? null, problem: got.problem ?? null, captured_at: now.toISOString(),
    }, { onConflict: 'platform,day' });
    let postError = null;
    if (got.posts.length) ({ error: postError } = await db.from('social_post_stats').upsert(got.posts, { onConflict: 'platform,post_ref' }));
    // Kept on the day's row too, so the report can say the post numbers are stale instead of "not in yet".
    if (postError) {
      got.problem = [got.problem, `Post numbers were not saved: ${String(postError.message ?? postError).slice(0, 200)}`].filter(Boolean).join(' ');
      await db.from('social_account_stats').update({ problem: got.problem }).eq('platform', platform).eq('day', day);
    }
    report[platform] = { followers: got.account?.followers ?? null, posts: got.posts.length, problem: got.problem ?? accountError?.message ?? null };
    log('collected', { platform, ...report[platform] });
  }
  return report;
}
