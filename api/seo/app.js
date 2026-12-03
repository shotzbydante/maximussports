/**
 * GET /api/seo/app?path=/nfl/teams/chiefs
 *
 * Serves the app (the built index.html) for the routes in _appPages.js, with
 * that page's own title, description, canonical link, structured data and a
 * plain-HTML summary in #root. Rewritten from vercel.json for every visitor,
 * person or crawler alike: the app starts exactly as before and React
 * replaces the summary on its first render.
 *
 * If anything here fails, the visitor still gets the plain app shell.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { getPublicWeek } from '../_lib/nflPublicWeek.js';
import { getNflStandings } from '../_lib/nflStandings.js';
import nbaStandingsHandler from '../nba/standings.js';
import { waitUntil } from '@vercel/functions';
import { matchAppPage, needs, buildAppPage, injectPage } from './_appPages.js';
import { capturePageFetch } from '../_lib/pageFetch.js';
import { visitorKind } from '../_lib/visitorKind.js';

const DATA_TIMEOUT_MS = 3500;
const PROD_ORIGIN = 'https://maximussports.ai';

let shellCache = null;

/** The built index.html: bundled with this function, else fetched from the deployment. */
async function loadShell(req) {
  if (shellCache) return shellCache;
  try {
    const html = await fs.readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8');
    if (html.includes('<div id="root">')) return (shellCache = html);
  } catch { /* not bundled: fetch it */ }
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const origins = [`https://${req.headers?.host}`, PROD_ORIGIN].filter((o, i, all) => o && all.indexOf(o) === i);
  for (const origin of origins) {
    try {
      const r = await fetch(`${origin}/index.html`, {
        headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
        signal: AbortSignal.timeout(DATA_TIMEOUT_MS),
      });
      const html = r.ok ? await r.text() : '';
      if (html.includes('<div id="root">')) return (shellCache = html);
    } catch { /* next */ }
  }
  throw new Error('index.html not found');
}

function withTimeout(promise) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), DATA_TIMEOUT_MS)),
  ]).catch(() => null);
}

/** Calls a JSON API handler in-process and returns what it would send. */
function callJson(handler, query = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      setHeader() { return res; },
      status(code) { res.statusCode = code; return res; },
      json(body) { resolve(res.statusCode < 400 ? body : null); return res; },
      send() { resolve(null); return res; },
      end() { resolve(null); return res; },
    };
    Promise.resolve(handler({ method: 'GET', query, headers: {}, url: '/' }, res)).catch(() => resolve(null));
  });
}

export async function loadData(match) {
  const want = needs(match);
  const [nflWeek, nflStandings, nbaStandings] = await Promise.all([
    want.nflWeek ? withTimeout(getPublicWeek()) : null,
    want.nflStandings ? withTimeout(getNflStandings()) : null,
    want.nbaStandings ? withTimeout(callJson(nbaStandingsHandler)) : null,
  ]);
  return { nflWeek, nflStandings, nbaStandings };
}

/**
 * Crawlers reach this through their own rewrite (`via=crawler`, matched on
 * the user agent in vercel.json). Their copy is never cached, so every
 * crawler fetch runs here and is counted; people get the cached copy.
 * Both get the same HTML.
 */
function countCrawler(req, pathname) {
  try {
    const userAgent = req.headers?.['user-agent'] || '';
    if (visitorKind(userAgent).kind === 'browser') return false;
    waitUntil(capturePageFetch({ path: pathname, userAgent, referer: req.headers?.referer, lib: 'maximus-seo-app' }));
    return true;
  } catch { return false; }
}

export default async function handler(req, res) {
  const raw = '/' + String(req.query?.path || '').replace(/^\/+/, '');
  const crawler = req.query?.via === 'crawler' && countCrawler(req, raw);
  const cache = (value) => res.setHeader('Cache-Control', crawler ? 'private, no-store' : value);
  let shell;
  try {
    shell = await loadShell(req);
  } catch (err) {
    console.warn(`[seo/app] no shell: ${err?.message}`);
    cache('no-store');
    res.setHeader('Retry-After', '5');
    return res.status(503).send('<!doctype html><meta charset="utf-8"><title>Maximus Sports</title><p>Maximus Sports is loading. Refresh the page in a moment.</p>');
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const match = matchAppPage(raw);
  let page = null;
  try {
    page = match ? buildAppPage(match, await loadData(match)) : null;
  } catch (err) {
    console.warn(`[seo/app] ${raw}: ${err?.message}`);
  }

  if (!page) {
    // A team or game that does not exist answers 404 (the app shows its own message).
    // Anything else falls back to the plain app shell.
    const missing = match && ['nflTeam', 'nbaTeam', 'mlbTeam', 'nflGame'].includes(match.kind);
    cache('public, s-maxage=300, stale-while-revalidate=3600');
    return res.status(missing ? 404 : 200).send(shell);
  }

  // Lines and records move through the day; the page itself is cheap to rebuild.
  cache('public, s-maxage=600, stale-while-revalidate=86400');
  return res.status(200).send(injectPage(shell, page));
}
