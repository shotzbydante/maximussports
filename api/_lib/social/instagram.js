/**
 * Instagram carousel publishing through Meta's Graph API, for the social engine.
 * A carousel is one container per image, a carousel container that lists them,
 * and a publish call. Instagram Login tokens ("IG...") go to graph.instagram.com;
 * Facebook-style tokens ("EAA...") to graph.facebook.com. The token is never logged.
 *
 * Ported from Politique (lib/social/instagram.ts): the publish call is checked
 * against the account's newest posts before any retry, because Meta can answer
 * "Fatal" or a rate limit while the post goes live anyway. A post is never sent twice.
 */

const VERSION = 'v23.0';

export const isFacebookToken = (token) => String(token || '').trim().startsWith('EAA');
const hostFor = (token) => (isFacebookToken(token) ? 'https://graph.facebook.com' : 'https://graph.instagram.com');

export class InstagramError extends Error {
  constructor(step, message, status, code, subcode) {
    super(`${step}: ${message}`);
    this.step = step;
    this.status = status;
    this.code = code;
    this.subcode = subcode;
  }

  /** The account may not post right now (a block or the daily cap): retrying makes it worse. */
  get blocked() {
    return [2207042, 2207050, 2207051].includes(this.subcode ?? 0) || /restrict certain activity|action blocked|publishing limit|account is restricted|inactive/i.test(this.message);
  }

  get rateLimited() {
    return [4, 17, 32, 613].includes(this.code ?? -1) || /request limit|rate limit|too many calls/i.test(this.message);
  }

  /** Meta's catch-all answers: often passing, worth one more try. */
  get transient() {
    if (this.blocked) return false;
    return this.rateLimited || [1, 2, -1, -2].includes(this.code ?? 0) || /\bfatal\b|unexpected error|unknown error|try again|temporarily/i.test(this.message);
  }
}

async function call(fetcher, step, method, path, params, token) {
  const url = new URL(`${hostFor(token)}/${path}`);
  const init = { method, signal: AbortSignal.timeout(30_000), headers: { Authorization: `Bearer ${token}` } };
  if (method === 'GET') for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  else init.body = new URLSearchParams(params);
  let res;
  try {
    res = await fetcher(url, init);
  } catch {
    throw new InstagramError(step, 'network error');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.error) {
    const e = body?.error;
    const detail = [
      e?.message ?? `HTTP ${res.status}`,
      e?.error_user_title && e.error_user_title !== e.message ? e.error_user_title : null,
      e?.error_user_msg ?? null,
      e?.code !== undefined ? `code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''}` : null,
      e?.fbtrace_id ? `trace ${e.fbtrace_id}` : null,
    ].filter(Boolean).join(' · ');
    throw new InstagramError(step, detail.slice(0, 450), res.status, e?.code, e?.error_subcode);
  }
  return body;
}

/** Who the token belongs to; also the check that it works. */
export async function instagramAccount(token, fetcher = fetch) {
  const me = await call(fetcher, 'account', 'GET', `${VERSION}/me`, { fields: 'user_id,username' }, token);
  return { userId: String(me.user_id ?? me.id ?? ''), username: me.username ?? '' };
}

/** The newest post on the account (any source, the app included), or null when it has none. */
export async function instagramLatestMedia(token, userId, fetcher = fetch) {
  const r = await call(fetcher, 'recent', 'GET', `${VERSION}/${userId}/media`, { fields: 'id,timestamp,permalink,media_type', limit: '1' }, token);
  const m = r.data?.[0];
  return m ? { id: m.id, at: m.timestamp ?? null, permalink: m.permalink ?? null, type: m.media_type ?? null } : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opening = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);

async function alreadyPublished(fetcher, userId, containerId, token, caption, startedAt) {
  try {
    const recent = await call(fetcher, 'recent', 'GET', `${VERSION}/${userId}/media`, { fields: 'id,timestamp,caption', limit: '5' }, token);
    const mine = recent.data?.find((m) => {
      const at = m.timestamp ? Date.parse(m.timestamp) : NaN;
      return Number.isFinite(at) && at >= startedAt - 120_000 && opening(m.caption) === opening(caption);
    });
    if (mine) return { id: mine.id };
  } catch { /* fall through */ }
  try {
    const s = await call(fetcher, 'status', 'GET', `${VERSION}/${containerId}`, { fields: 'status_code' }, token);
    if (s.status_code === 'PUBLISHED') return { id: containerId };
  } catch { /* fall through */ }
  return null;
}

/**
 * @param {{ userId: string, token: string, imageUrls: string[], caption: string, firstComment?: string }} input
 * @returns {Promise<{ mediaId: string, permalink: string|null, commentError: string|null }>}
 */
export async function publishCarousel(input, opts = {}) {
  const fetcher = opts.fetcher ?? fetch;
  const { userId, token } = input;
  if (!userId || !token) throw new InstagramError('validate', 'Instagram is not connected (INSTAGRAM_ACCOUNT_ID / INSTAGRAM_ACCESS_TOKEN)');
  if (input.imageUrls.length < 2 || input.imageUrls.length > 10) throw new InstagramError('validate', 'a carousel needs 2 to 10 images');
  if (input.imageUrls.some((u) => !String(u).startsWith('https://'))) throw new InstagramError('validate', 'image links must be https');

  const startedAt = Date.now();
  const children = [];
  for (const image_url of input.imageUrls) {
    const item = await call(fetcher, 'image', 'POST', `${VERSION}/${userId}/media`, { image_url, is_carousel_item: 'true' }, token);
    children.push(item.id);
  }
  const carousel = await call(fetcher, 'carousel', 'POST', `${VERSION}/${userId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: input.caption }, token);

  const maxPolls = opts.maxPolls ?? 16;
  for (let i = 0; i < maxPolls; i++) {
    await sleep(opts.pollMs ?? 5000);
    const s = await call(fetcher, 'status', 'GET', `${VERSION}/${carousel.id}`, { fields: 'status_code' }, token);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new InstagramError('status', `container ${s.status_code}`);
    if (i === maxPolls - 1) throw new InstagramError('status', 'container not ready in time');
  }

  const publishOnce = async () => {
    try {
      return await call(fetcher, 'publish', 'POST', `${VERSION}/${userId}/media_publish`, { creation_id: carousel.id }, token);
    } catch (e) {
      for (let i = 0; i < 3; i++) {
        if (i > 0) await sleep(opts.settleMs ?? 15_000);
        const live = await alreadyPublished(fetcher, userId, carousel.id, token, input.caption, startedAt);
        if (live) return live;
      }
      throw e;
    }
  };
  let published;
  try {
    published = await publishOnce();
  } catch (e) {
    if (!(e instanceof InstagramError && e.transient)) throw e;
    await sleep(e.rateLimited ? (opts.retryMs ?? 30_000) : (opts.settleMs ?? 15_000));
    published = (await alreadyPublished(fetcher, userId, carousel.id, token, input.caption, startedAt)) ?? (await publishOnce());
  }

  let permalink = null;
  try {
    permalink = (await call(fetcher, 'permalink', 'GET', `${VERSION}/${published.id}`, { fields: 'permalink' }, token)).permalink ?? null;
  } catch { /* the post is live either way */ }
  let commentError = null;
  if (input.firstComment?.trim()) {
    try {
      await call(fetcher, 'comment', 'POST', `${VERSION}/${published.id}/comments`, { message: input.firstComment }, token);
    } catch (e) {
      commentError = e?.message || 'comment failed';
    }
  }
  return { mediaId: published.id, permalink, commentError };
}

// ── Reading (daily stats) ──────────────────────────────────────────────────

/** Follower, following and post counts for the account. */
export async function instagramProfile(token, userId, fetcher = fetch) {
  const r = await call(fetcher, 'profile', 'GET', `${VERSION}/${userId}`, { fields: 'username,followers_count,follows_count,media_count' }, token);
  const n = (v) => (Number.isFinite(Number(v)) && v !== null && v !== undefined ? Number(v) : null);
  return { username: r.username ?? '', followers: n(r.followers_count), following: n(r.follows_count), posts: n(r.media_count) };
}

/** The newest posts on the account (the app's and hand-made ones), with likes and comments. */
export async function instagramRecentMedia(token, userId, limit = 25, fetcher = fetch) {
  const r = await call(fetcher, 'recent', 'GET', `${VERSION}/${userId}/media`, {
    fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count',
    limit: String(limit),
  }, token);
  return (r.data ?? []).map((m) => ({
    id: String(m.id),
    caption: m.caption ?? '',
    type: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : m.media_type === 'VIDEO' ? 'video' : 'image',
    permalink: m.permalink ?? null,
    at: m.timestamp ?? null,
    likes: typeof m.like_count === 'number' ? m.like_count : null,
    comments: typeof m.comments_count === 'number' ? m.comments_count : null,
  }));
}

/**
 * Lifetime insights for one post, as { reach, saved, shares, views, total_interactions }.
 * Meta refuses the whole call when one metric does not fit the post, so the
 * list is tried from fullest to barest. Throws only when even the barest fails
 * (usually the token lacks the insights permission).
 */
export async function instagramMediaInsights(token, mediaId, fetcher = fetch) {
  const tries = ['reach,saved,shares,views,total_interactions', 'reach,saved,shares,total_interactions', 'reach,saved,shares', 'reach'];
  let last;
  for (const metric of tries) {
    try {
      const r = await call(fetcher, 'insights', 'GET', `${VERSION}/${mediaId}/insights`, { metric }, token);
      const out = {};
      for (const d of r.data ?? []) {
        const v = d?.values?.[0]?.value ?? d?.total_value?.value;
        if (typeof v === 'number') out[d.name] = v;
      }
      return out;
    } catch (e) {
      last = e;
      if (e instanceof InstagramError && (e.rateLimited || e.status === 401 || e.code === 190 || e.code === 10 || e.code === 200)) break;
    }
  }
  throw last;
}
