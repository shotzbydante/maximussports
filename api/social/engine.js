/**
 * /api/social/engine  (admin only)
 *
 * The queue dashboard's API (src/pages/SocialQueue.jsx).
 *   GET   settings (X status included), the recap queue
 *   GET ?view=connections   live Instagram check + last sent / last failed per destination
 *   POST  { action, ... }:
 *     make        { kind?, sport, slateDate, days?, topic?, theme?, mascot?, ink? }   draw a draft
 *                                              kind called_it (default; days 1 = that slate, 7 = the 7 slates ending on it),
 *                                              tease (tonight's top play), night (same-night result) or explainer (topic)
 *   GET ?view=scorecard&days=7   visitors and sign-ups by format, from PostHog
 *     restyle     { id, theme?, mascot?, ink? }   redraw the slides in a new look (same results and text)
 *     send_to     { id, instagram, x }           where it goes; at least one stays on
 *     schedule    { id, at: "YYYY-MM-DDTHH:mm" } (in the settings time zone)
 *     unschedule  { id }                         back to draft
 *     skip        { id }
 *     delete      { id }
 *     rebuild     { id, days? }                  draw again from today's data (days changes the window)
 *     text        { id, caption?, xText? }
 *     x           { id, enabled }                also send to X
 *     post_now    { id }                         Instagram now (and X when on)
 *     post_x      { id }                         X now (retries a failed X send)
 *     settings    { daily, formats, xDailyEnabled }
 *     x_connect   {}                             returns { url } for X's sign-in page
 *     x_disconnect {}
 *     x_test      {}                             live X check (one read) + credit balance
 */
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { requireAdminOrCron } from '../_lib/requireAuth.js';
import { internalBaseUrl } from '../_lib/siteUrl.js';
import { parseLocalDateTime } from '../_lib/social/clock.js';
import {
  SocialError, connectionReport, createCalledItPost, createBeatClosePost, createBoardPost, createPreviewPost, listPreviewGames, createExplainerPost, createNightPost, createTeasePost, deletePost, disconnectX, listPosts, publicSettings, publishNow, publishToX,
  readSettings, rebuildPost, restylePost, saveSettings, setPostDestinations, setPostStatus, setPostX, startXConnect, testX, updatePostText,
} from '../_lib/social/store.js';
import { SITE, SPORTS } from '../_lib/social/calledIt.js';
import { EXPLAINERS } from '../_lib/social/explainers.js';
import { scorecard } from '../_lib/social/scorecard.js';

export const config = { maxDuration: 300 };

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(typeof req.body === 'string' ? req.body : '{}');
  } catch {
    return {};
  }
}

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return undefined;
  res.setHeader('Cache-Control', 'no-store');
  const db = getSupabaseAdmin();
  try {
    if (req.method === 'GET' && req.query?.view === 'connections') {
      return res.status(200).json({ ok: true, ...(await connectionReport(db)) });
    }
    if (req.method === 'GET' && req.query?.view === 'preview_games') {
      return res.status(200).json({ ok: true, games: await listPreviewGames() });
    }
    if (req.method === 'GET' && req.query?.view === 'scorecard') {
      return res.status(200).json({ ok: true, ...(await scorecard(db, { days: req.query?.days })) });
    }
    if (req.method === 'GET') {
      const [settings, posts] = await Promise.all([readSettings(db), listPosts(db)]);
      return res.status(200).json({ ok: true, settings: publicSettings(settings), posts, sports: Object.fromEntries(Object.entries(SPORTS).map(([k, v]) => [k, v.label])), topics: Object.fromEntries(Object.entries(EXPLAINERS).map(([k, v]) => [k, v.label])) });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
    const b = await body(req);
    const settings = await readSettings(db);
    const tz = settings.time_zone || 'America/Los_Angeles';
    switch (b.action) {
      case 'make': {
        const common = {
          sport: b.sport, slateDate: b.slateDate, style: { theme: b.theme, mascot: b.mascot, ink: b.ink },
          // X is ticked on a new draft whenever X is connected; nothing goes out until it is scheduled or posted.
          origin: 'manual', status: 'draft', xEnabled: Boolean(settings.x_refresh_sealed && (b.x ?? (b.kind && b.kind !== 'called_it' ? true : settings.x_daily_enabled))),
        };
        const r = b.kind === 'tease' ? await createTeasePost(db, common)
          : b.kind === 'night' ? await createNightPost(db, { ...common, force: true })
            : b.kind === 'explainer' ? await createExplainerPost(db, { ...common, topic: b.topic })
              : b.kind === 'beat_close' ? await createBeatClosePost(db, common)
              : b.kind === 'board' ? await createBoardPost(db, common)
              : b.kind === 'preview' ? await createPreviewPost(db, { ...common, gameId: b.gameId || null })
              : await createCalledItPost(db, { ...common, days: b.days });
        return res.status(200).json({ ok: true, ...r });
      }
      case 'schedule': {
        const at = parseLocalDateTime(b.at, tz);
        if (!at || at.getTime() < Date.now() - 60_000) throw new SocialError('bad_time', 'Pick a time in the future.');
        await setPostStatus(db, b.id, 'scheduled', at);
        break;
      }
      case 'unschedule': await setPostStatus(db, b.id, 'draft'); break;
      case 'skip': await setPostStatus(db, b.id, 'skipped'); break;
      case 'delete': await deletePost(db, b.id); break;
      case 'rebuild': return res.status(200).json({ ok: true, ...(await rebuildPost(db, b.id, { days: b.days, style: b.theme || b.mascot || b.ink ? { theme: b.theme, mascot: b.mascot, ink: b.ink } : undefined })) });
      case 'restyle': return res.status(200).json({ ok: true, ...(await restylePost(db, b.id, { theme: b.theme, mascot: b.mascot, ink: b.ink })) });
      case 'send_to': await setPostDestinations(db, b.id, { instagram: b.instagram, x: Boolean(b.x) && Boolean(settings.x_refresh_sealed) }); break;
      case 'text': await updatePostText(db, b.id, { caption: b.caption, xText: b.xText }); break;
      case 'x': await setPostX(db, b.id, Boolean(b.enabled)); break;
      case 'post_now': return res.status(200).json({ ok: true, post: await publishNow(db, b.id) });
      case 'post_x': return res.status(200).json({ ok: true, post: await publishToX(db, b.id, { retryFailed: true }) });
      case 'settings': return res.status(200).json({ ok: true, settings: publicSettings(await saveSettings(db, b)) });
      case 'x_connect': return res.status(200).json({ ok: true, url: await startXConnect(db, process.env.VERCEL_ENV === 'production' ? SITE : internalBaseUrl(req)) });
      case 'x_disconnect': await disconnectX(db); break;
      case 'x_test': return res.status(200).json({ ok: true, test: await testX(db) });
      default: return res.status(400).json({ ok: false, error: 'Unknown action' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    const known = e instanceof SocialError;
    console.error('[social/engine]', String(e?.message || e).slice(0, 300));
    return res.status(known ? 400 : 500).json({ ok: false, error: e?.message || 'Something went wrong.' });
  }
}
