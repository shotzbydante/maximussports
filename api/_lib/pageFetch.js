/**
 * One PostHog event, `site_page_fetched`, for a page fetched by a crawler,
 * an AI agent or a person. Shared by middleware.js (the plain-HTML pages and
 * site files) and api/seo/app.js (the app's own pages, crawlers only).
 * No IP address is sent.
 */
import { visitorKind } from './visitorKind.js';

const PH_KEY = process.env.POSTHOG_API_KEY || process.env.VITE_POSTHOG_KEY || '';
const PH_HOST = process.env.POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || 'https://app.posthog.com';

export const canCapture = () => !!PH_KEY;

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return null; }
}

/** The event body. Pure. */
export function pageFetchEvent({ path, userAgent, referer, lib = 'maximus-middleware', env = process.env.VERCEL_ENV || 'unknown' }) {
  const ua = String(userAgent || '');
  const { agent, kind } = visitorKind(ua);
  return {
    api_key: PH_KEY,
    event: 'site_page_fetched',
    // One PostHog person per named agent; people in a browser are not profiled here.
    distinct_id: kind === 'browser' || kind === 'unknown' ? 'page-fetch:person' : `agent:${agent}`,
    properties: {
      path,
      agent,
      agent_kind: kind,
      user_agent: ua.slice(0, 200),
      referrer_host: hostOf(referer),
      env,
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: lib,
    },
  };
}

/** Sends the event. Never throws. */
export async function capturePageFetch(args) {
  if (!PH_KEY) return;
  try {
    const res = await fetch(`${PH_HOST}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pageFetchEvent(args)),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.warn(`[page-fetch] capture failed: ${res.status}`);
  } catch (err) {
    console.warn(`[page-fetch] capture error: ${err?.message}`);
  }
}
