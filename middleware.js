/**
 * Records who fetches the pages written for search engines and AI agents.
 *
 * Crawlers and AI agents do not run JavaScript, so the browser analytics
 * never see them, and these pages are served from the CDN cache, so their
 * functions do not run on most requests either. This runs in front of the
 * cache, on the paths in `matcher` only (the six site files and the per-game pages), and sends one PostHog event
 * per request: `site_page_fetched`.
 *
 * It never changes the response and never delays it: the event is sent
 * after the response is on its way, and any failure here is swallowed.
 * No IP address is sent. The app's own pages are measured in
 * api/seo/app.js instead, for crawlers only, so people's page loads do not
 * pass through here.
 */
import { next } from '@vercel/functions';
import { capturePageFetch, canCapture } from './api/_lib/pageFetch.js';

export const config = {
  runtime: 'nodejs',
  matcher: ['/nfl-picks', '/ask-maximus', '/about', '/llms.txt', '/robots.txt', '/sitemap.xml', '/nfl/:matchup([a-z0-9]+-vs-[a-z0-9]+-prediction)'],
};

export default function middleware(request, context) {
  try {
    if (canCapture() && request.method === 'GET') {
      const work = capturePageFetch({
        path: new URL(request.url).pathname,
        userAgent: request.headers.get('user-agent'),
        referer: request.headers.get('referer'),
      });
      if (context?.waitUntil) context.waitUntil(work);
    }
  } catch { /* measuring must never break the page */ }
  // The header only shows that this ran; it carries nothing else.
  return next({ headers: { 'x-mx-measured': canCapture() ? '1' : 'no-key' } });
}
