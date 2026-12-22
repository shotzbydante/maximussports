/**
 * X (Twitter) publishing through the X API v2 with an OAuth 2.0 user token for
 * the Maximus X account. Only api.x.com (and x.com for the sign-in page) are
 * contacted; tokens and the client secret are never logged. Storage and refresh
 * bookkeeping live in store.js. Ported from Politique (lib/social/x.ts).
 *
 * Facts relied on (X docs, Dec 2026):
 * - User access tokens last 2 hours; each refresh returns a new refresh token
 *   (the old one stops working), so the new pair is saved every time.
 * - Images: POST /2/media/upload (media.write scope), up to 5 MB each, then
 *   POST /2/tweets with up to 4 media ids. 280 characters; a link counts as 23.
 * - GET /2/usage/credits gives the pay-per-use balance in US dollars.
 */

const API = 'https://api.x.com';
const AUTHORIZE = 'https://x.com/i/oauth2/authorize';

export const X_SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'];
export const X_MAX_IMAGES = 4;
export const X_TEXT_LIMIT = 280;
/** Our own text stays under this so nothing is cut off. */
export const X_TEXT_TARGET = 250;
export const X_LINK_LENGTH = 23;
/** One post with a link on the pay-per-use plan (USD); a plain post is about $0.015. */
export const X_COST_WITH_LINK = 0.2;
export const X_LOW_BALANCE = 2;

export class XError extends Error {
  constructor(step, message, status) {
    super(`${step}: ${message}`);
    this.step = step;
    this.status = status;
  }
  get unauthorized() {
    return this.status === 401 || /invalid_grant|invalid_request.*refresh|unauthorized/i.test(this.message);
  }
  get noCredit() {
    return this.status === 402 || /credit|insufficient|payment required/i.test(this.message);
  }
}

function messageOf(body, status) {
  const b = body ?? {};
  const text = b.error_description ?? b.detail ?? b.errors?.[0]?.message ?? b.errors?.[0]?.detail ?? (typeof b.error === 'string' ? b.error : null) ?? b.title ?? `HTTP ${status}`;
  return String(text).slice(0, 300);
}

async function request(fetcher, step, path, init) {
  let res;
  try {
    res = await fetcher(`${API}${path}`, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new XError(step, 'network error');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || (body.errors && !body.data && !body.access_token)) throw new XError(step, messageOf(body, res.status), res.status);
  return body;
}

/** X_CLIENT_ID and X_CLIENT_SECRET from the environment; null until both are set. */
export function xClient(env = process.env) {
  const clientId = String(env.X_CLIENT_ID ?? '').trim();
  const clientSecret = String(env.X_CLIENT_SECRET ?? '').trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

async function tokenRequest(fetcher, step, client, body) {
  try {
    return await request(fetcher, step, '/2/oauth2/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch (e) {
    if (e instanceof XError && /authorization header|invalid_client|unauthorized_client/i.test(e.message)) {
      throw new XError(step, 'X did not accept the app\'s Client Secret. Copy the OAuth 2.0 Client Secret from the X Developer Console again, update X_CLIENT_SECRET in Vercel, and redeploy.', e.status);
    }
    throw e;
  }
}

function tokensFrom(r, step) {
  if (!r.access_token || !r.refresh_token) throw new XError(step, 'X did not return both tokens (is offline.access allowed?)');
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: new Date(Date.now() + (r.expires_in ?? 7200) * 1000), scopes: String(r.scope ?? '').split(/\s+/).filter(Boolean) };
}

export async function refreshXToken(client, refreshToken, fetcher = fetch) {
  return tokensFrom(await tokenRequest(fetcher, 'refresh', client, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: client.clientId })), 'refresh');
}

export function xAuthorizeUrl(client, redirectUri, state, codeChallenge) {
  const u = new URL(AUTHORIZE);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', client.clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('scope', X_SCOPES.join(' '));
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  return u.toString();
}

export async function exchangeXCode(client, code, redirectUri, codeVerifier, fetcher = fetch) {
  return tokensFrom(await tokenRequest(fetcher, 'connect', client, new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: codeVerifier, client_id: client.clientId })), 'connect');
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

export async function xMe(token, fetcher = fetch) {
  const r = await request(fetcher, 'account', '/2/users/me', { headers: bearer(token) });
  if (!r.data?.id || !r.data.username) throw new XError('account', 'no account in the reply');
  return { id: r.data.id, username: r.data.username };
}

/** Our own follower counts. One user read. */
export async function xProfile(token, fetcher = fetch) {
  const r = await request(fetcher, 'profile', '/2/users/me?user.fields=public_metrics', { headers: bearer(token) });
  const m = r.data?.public_metrics;
  if (!r.data?.id || !m) throw new XError('profile', 'no counts in the reply');
  return { id: r.data.id, username: r.data.username ?? '', followers: m.followers_count ?? null, following: m.following_count ?? null, posts: m.tweet_count ?? null };
}

/** Our newest posts with their public counts. X bills each post returned, so the list stays short. */
export async function xRecentPosts(token, userId, limit = 10, fetcher = fetch) {
  const q = new URLSearchParams({ max_results: String(Math.min(100, Math.max(5, limit))), exclude: 'retweets,replies', 'tweet.fields': 'public_metrics,created_at' });
  let res;
  try {
    res = await fetcher(`${API}/2/users/${encodeURIComponent(userId)}/tweets?${q}`, { headers: bearer(token), signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new XError('posts', 'network error');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || (body.errors && !body.data && !body.meta)) throw new XError('posts', messageOf(body, res.status), res.status);
  return (body.data ?? []).map((t) => {
    const m = t.public_metrics ?? {};
    return { id: String(t.id), text: t.text ?? '', at: t.created_at ?? null, likes: m.like_count ?? null, replies: m.reply_count ?? null, reposts: (m.retweet_count ?? 0) + (m.quote_count ?? 0), bookmarks: m.bookmark_count ?? null, views: m.impression_count ?? null };
  });
}

export async function xCredits(token, fetcher = fetch) {
  const r = await request(fetcher, 'credits', '/2/usage/credits', { headers: bearer(token) });
  const d = r.data;
  if (!d || typeof d.total_balance !== 'number') throw new XError('credits', 'no balance in the reply');
  return { total: d.total_balance, prepaid: d.prepaid_balance ?? 0, free: d.free_balance ?? 0 };
}

export async function uploadXImage(token, jpeg, fetcher = fetch) {
  if (jpeg.length > 5 * 1024 * 1024) throw new XError('image', 'an image is larger than X\'s 5 MB limit');
  const form = new FormData();
  form.set('media', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'slide.jpg');
  form.set('media_category', 'tweet_image');
  const r = await request(fetcher, 'image', '/2/media/upload', { method: 'POST', headers: bearer(token), body: form });
  if (!r.data?.id) throw new XError('image', 'no media id in the reply');
  return r.data.id;
}

/** Never retried here: X has no "did that go through?" call, so a repeat could post twice. */
export async function createXPost(token, text, mediaIds, fetcher = fetch) {
  if (mediaIds.length > X_MAX_IMAGES) throw new XError('validate', `a post can carry at most ${X_MAX_IMAGES} images`);
  if (xLength(text) > X_TEXT_LIMIT) throw new XError('validate', `the text is over ${X_TEXT_LIMIT} characters`);
  const body = { text };
  if (mediaIds.length) body.media = { media_ids: mediaIds };
  const r = await request(fetcher, 'post', '/2/tweets', { method: 'POST', headers: { ...bearer(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.data?.id) throw new XError('post', 'no post id in the reply');
  return { id: r.data.id };
}

/** One more post in a thread: a reply to our own post. Not retried, for the same reason. */
export async function createXReply(token, text, replyToId, fetcher = fetch) {
  if (xLength(text) > X_TEXT_LIMIT) throw new XError('validate', `the text is over ${X_TEXT_LIMIT} characters`);
  const body = { text, reply: { in_reply_to_tweet_id: String(replyToId) } };
  const r = await request(fetcher, 'post', '/2/tweets', { method: 'POST', headers: { ...bearer(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.data?.id) throw new XError('post', 'no post id in the reply');
  return { id: r.data.id };
}

export const xPostUrl = (username, id) => `https://x.com/${encodeURIComponent(username)}/status/${encodeURIComponent(id)}`;

const LINK = /https?:\/\/\S+|\b(?:[a-z0-9-]+\.)+(?:com|org|net|gov|ai|io|us)(?:\/\S*)?/gi;

/** Length as X counts it: every link is 23, emoji and other wide characters count 2. */
export function xLength(text) {
  let n = 0;
  const rest = String(text ?? '').replace(LINK, () => {
    n += X_LINK_LENGTH;
    return '';
  });
  for (const ch of rest) n += (ch.codePointAt(0) ?? 0) > 0x10ff ? 2 : 1;
  return n;
}

