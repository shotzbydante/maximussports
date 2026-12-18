/**
 * The scorecard: which format brings people in. Posts sent come from
 * social_posts; visitors, emails and confirmed sign-ups come from PostHog,
 * grouped by the utm_campaign each post's link carries:
 *
 *   called_it_<sport>_<date>   tease_<sport>_<date>   night_<sport>_<date>
 *   explainer_<topic>          x_profile / home (the profile links)
 *
 * Instagram posts cannot carry their own link (it is "link in bio"), so only
 * X posts are measured one by one; Instagram is measured through the bio link
 * and through boosted posts' own campaigns.
 *
 * Needs POSTHOG_PERSONAL_API_KEY (a personal key with the Query Read scope).
 * Without it the card still lists what was sent. Read-only.
 */
import { FORMATS } from '../../../src/features/social/calledItStyle.js';

const DEFAULT_HOST = 'https://us.posthog.com';
const DEFAULT_PROJECT = '327703';
export const SCORECARD_DAYS = [7, 14, 30];

/** Which format a campaign name belongs to. Pure. */
export function formatOfCampaign(campaign) {
  const c = String(campaign ?? '');
  if (/^called_it_/.test(c)) return 'called_it';
  if (/^tease_/.test(c)) return 'tease';
  if (/^night_/.test(c)) return 'night';
  if (/^explainer_/.test(c)) return 'explainer';
  if (/^beat_the_close/.test(c)) return 'beat_close';
  if (/^board_/.test(c)) return 'board';
  if (/^preview_/.test(c)) return 'preview';
  if (c === 'x_profile' || c === 'home' || c === 'bio' || c === 'record') return 'profile';
  return 'other';
}

const LABEL = { ...Object.fromEntries(Object.entries(FORMATS).map(([k, v]) => [k, v.label])), profile: 'Profile and bio links', other: 'Other campaigns' };

export function scorecardQuery(days) {
  return `SELECT properties.utm_source AS source, properties.utm_medium AS medium, properties.utm_campaign AS campaign,
  count(DISTINCT if(event = '$pageview', person_id, NULL)) AS visitors,
  count(DISTINCT if(event IN ('email_capture_submitted', 'signup_started'), person_id, NULL)) AS emails,
  count(DISTINCT if(event = 'signup_code_verified', person_id, NULL)) AS signups
FROM events
WHERE timestamp >= now() - INTERVAL ${Number(days)} DAY
  AND properties.utm_source IN ('x', 'instagram')
  AND event IN ('$pageview', 'email_capture_submitted', 'signup_started', 'signup_code_verified')
GROUP BY source, medium, campaign
ORDER BY visitors DESC
LIMIT 300`;
}

/** Folds campaign rows into one line per format and source. Pure. */
export function summarizeScorecard(rows, sent = {}) {
  const by = new Map();
  for (const r of rows) {
    const format = formatOfCampaign(r.campaign);
    const key = `${format}|${r.source}`;
    const cur = by.get(key) ?? { format, label: LABEL[format], source: r.source, visitors: 0, emails: 0, signups: 0, campaigns: 0 };
    cur.visitors += r.visitors;
    cur.emails += r.emails;
    cur.signups += r.signups;
    cur.campaigns += 1;
    by.set(key, cur);
  }
  const order = ['called_it', 'tease', 'night', 'explainer', 'profile', 'other'];
  // Every format that sent something to X gets a line, even with no visitors yet.
  for (const f of Object.keys(FORMATS)) {
    if ((sent[f]?.x ?? 0) > 0 && !by.has(`${f}|x`)) by.set(`${f}|x`, { format: f, label: LABEL[f], source: 'x', visitors: 0, emails: 0, signups: 0, campaigns: 0 });
  }
  return [...by.values()]
    .map((r) => ({ ...r, posts: FORMATS[r.format] ? sent[r.format]?.[r.source] ?? 0 : null, perPost: FORMATS[r.format] && r.source === 'x' && sent[r.format]?.x ? Math.round((r.visitors / sent[r.format].x) * 10) / 10 : null }))
    .sort((a, b) => (a.source === b.source ? 0 : a.source === 'x' ? -1 : 1) || order.indexOf(a.format) - order.indexOf(b.format));
}

async function sentCounts(db, since) {
  const { data } = await db.from('social_posts').select('kind, lifecycle_status, posted_at, x_status, x_posted_at, response_stage').eq('content_studio_section', 'called-it').or(`posted_at.gte.${since},x_posted_at.gte.${since}`).limit(1000);
  const out = {};
  for (const p of data ?? []) {
    const k = FORMATS[p.kind] ? p.kind : 'called_it';
    out[k] ??= { instagram: 0, x: 0 };
    if (p.lifecycle_status === 'posted' && p.response_stage !== 'x_only' && p.posted_at >= since) out[k].instagram++;
    if (p.x_status === 'posted' && p.x_posted_at >= since) out[k].x++;
  }
  return out;
}

const cache = new Map();

export async function scorecard(db, { days = 7, fetcher = fetch, env = process.env, now = new Date() } = {}) {
  const span = SCORECARD_DAYS.includes(Number(days)) ? Number(days) : 7;
  const since = new Date(now.getTime() - span * 86_400_000).toISOString();
  const sent = await sentCounts(db, since);
  const key = String(env.POSTHOG_PERSONAL_API_KEY ?? '').trim();
  if (!key) return { configured: false, days: span, sent, formats: summarizeScorecard([], sent), campaigns: [] };
  const hit = cache.get(span);
  let rows = hit && now.getTime() - hit.at < 10 * 60_000 ? hit.rows : null;
  if (!rows) {
    const host = String(env.POSTHOG_API_HOST || DEFAULT_HOST).replace(/\/$/, '');
    const project = String(env.POSTHOG_PROJECT_ID || DEFAULT_PROJECT);
    let res;
    try {
      res = await fetcher(`${host}/api/projects/${encodeURIComponent(project)}/query/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: { kind: 'HogQLQuery', query: scorecardQuery(span) }, name: 'social scorecard' }),
        signal: AbortSignal.timeout(25_000),
      });
    } catch {
      return { configured: true, days: span, sent, problem: 'PostHog did not answer. Try again in a minute.', formats: summarizeScorecard([], sent), campaigns: [] };
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.results)) {
      const why = res.status === 401 || res.status === 403 ? 'PostHog refused the key. It needs the Query Read scope for this project.' : `PostHog answered ${res.status}.`;
      return { configured: true, days: span, sent, problem: why, formats: summarizeScorecard([], sent), campaigns: [] };
    }
    rows = body.results.map(([source, medium, campaign, visitors, emails, signups]) => ({ source, medium: medium ?? null, campaign: campaign ?? '(none)', visitors: Number(visitors) || 0, emails: Number(emails) || 0, signups: Number(signups) || 0 }));
    cache.set(span, { at: now.getTime(), rows });
  }
  return {
    configured: true, days: span, sent,
    formats: summarizeScorecard(rows, sent),
    campaigns: rows.slice(0, 40).map((r) => ({ ...r, format: formatOfCampaign(r.campaign) })),
  };
}
