/**
 * The social engine's queue and settings (Supabase social_posts + social_settings),
 * modeled on Politique's lib/social/posts.ts:
 *
 *   - one queue: draft -> scheduled -> publishing -> posted | failed | skipped
 *   - a post goes to Instagram and, when x_enabled, to X; each at most once
 *   - X tokens are sealed in social_settings and rotated on every refresh
 *
 * Nothing here publishes on its own: posts go out only when they are scheduled
 * (by the owner, or by the daily lineup once the owner turns a sport on) or
 * when the owner presses Post now.
 */
import { createHash, randomBytes } from 'node:crypto';
import { getInstagramCredentials } from '../instagramAuth.js';
import { InstagramError, instagramAccount, instagramLatestMedia, publishCarousel } from './instagram.js';
import { XError, X_COST_WITH_LINK, X_TEXT_LIMIT, createXPost, createXReply, exchangeXCode, refreshXToken, uploadXImage, xAuthorizeUrl, xClient, xCredits, xLength, xMe } from './x.js';
import { canSeal, open, seal, sealKeyState } from './seal.js';
import { ALL_KEY, SPORTS, SPORT_KEYS, buildAllDeck, cfgFor, highlightedTeams, buildCaption, buildDeck, buildXText, loadPicks, loadTeams, textProblems } from './calledIt.js';
import { buildPreviewCaption, buildPreviewDeck, buildPreviewXText, choosePreviewGame } from './preview.js';
import { MIN_BOARD, boardProof, buildBoardCaption, buildBoardDeck, buildBoardXText, chooseBoard, loadBoardPicks } from './board.js';
import { AUTO_SPANS, AUTO_WINDOW, FORMATS, normalizeWeekdays, ROTATE, nextGround, normalizeDays, palette, proofFile, normalizeStyle, normalizeWindow, pickXSlides, resolveDailyStyle, splitThread } from '../../../src/features/social/calledItStyle.js';
import { loadTeamSheet } from './teamSheet.js';
import { slidesFor } from './formatSlides.js';
import { CALL_TIERS, buildTeaseCaption, buildTeaseDeck, buildTeaseXText, chooseTease, gradeSlate, loadTonight, slateCouldBeFinal, teaseProof } from './formats.js';
import { EXPLAINERS, buildExplainerCaption, buildExplainerDeck, buildExplainerThread, explainerKey, nextExplainer } from './explainers.js';
import { loadBrandAssets, loadLogos, renderHtmlSlides } from './htmlRenderer.js';
import { buildBeatCloseCaption, buildBeatCloseDeck, buildBeatCloseXText, loadClosePicks } from './beatClose.js';

export const BUCKET = 'social-assets';
export const SECTION = 'called-it';

export class SocialError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

// ── Settings ───────────────────────────────────────────────────────────────

const DEFAULT_DAILY = {
  // weekdays: null = every day; [1, 4] = Mondays and Thursdays (see CADENCES).
  nba: { enabled: false, hour: 10, minute: 0, days: 'auto', theme: 'rotate', mascot: '3d', weekdays: null },
  ncaam: { enabled: false, hour: 11, minute: 30, days: 'auto', theme: 'rotate', mascot: '3d', weekdays: null },
  nfl: { enabled: false, hour: 9, minute: 0, days: 'auto', theme: 'rotate', mascot: '3d', weekdays: null },
  // The merged recap: one post for every league. While it is on, the per-sport recaps are not drawn.
  all: { enabled: false, hour: 6, minute: 0, days: 'auto', theme: 'rotate', mascot: '3d', weekdays: [1, 4] },
};

/**
 * The other formats' automations, all off until the owner turns one on.
 * tease: posts at the sport's time when a recommended pick is on the board.
 * night: posts once the slate's last game is final. explainer: one a week.
 */
const DEFAULT_FORMATS = {
  tease: { nba: { enabled: false, hour: 14, minute: 0 }, ncaam: { enabled: false, hour: 14, minute: 30 }, nfl: { enabled: false, hour: 9, minute: 30 } },
  night: { nba: { enabled: false }, ncaam: { enabled: false }, nfl: { enabled: false } },
  explainer: { enabled: false, weekday: 3, hour: 11, minute: 0 },
  // Beat the Close: weekly, the 7 slates ending the day before.
  beat_close: { enabled: false, weekday: 2, hour: 10, minute: 0 },
  // The Top 5: the daily ranked board, every sport, late morning.
  board: { enabled: false, hour: 10, minute: 0 },
  // Game preview: on a day with a marquee NFL game it takes the Top 5's slot (same time).
  preview: { enabled: false },
};

function mergeFormats(saved) {
  const perSport = (kind) => Object.fromEntries(Object.entries(DEFAULT_FORMATS[kind]).map(([k, d]) => [k, { ...d, ...(saved?.[kind]?.[k] ?? {}) }]));
  return { tease: perSport('tease'), night: perSport('night'), explainer: { ...DEFAULT_FORMATS.explainer, ...(saved?.explainer ?? {}) }, beat_close: { ...DEFAULT_FORMATS.beat_close, ...(saved?.beat_close ?? {}) }, board: { ...DEFAULT_FORMATS.board, ...(saved?.board ?? {}) }, preview: { enabled: Boolean(saved?.preview?.enabled) } };
}

export async function readSettings(db) {
  const { data, error } = await db.from('social_settings').select('*').eq('id', true).maybeSingle();
  if (error) throw new SocialError('settings_unavailable', `social_settings: ${error.message}`);
  const s = data ?? { id: true, time_zone: 'America/Los_Angeles', x_daily_enabled: false };
  s.daily = Object.fromEntries(Object.entries(DEFAULT_DAILY).map(([k, d]) => [k, { ...d, ...(s.daily?.[k] ?? {}) }]));
  s.formats = mergeFormats(s.formats);
  return s;
}

/** Settings without anything sealed, for the dashboard. */
export function publicSettings(s) {
  return {
    daily: s.daily,
    formats: s.formats,
    timeZone: s.time_zone,
    xDailyEnabled: Boolean(s.x_daily_enabled),
    x: {
      configured: Boolean(xClient()),
      canSeal: canSeal(),
      sealKey: sealKeyState(),
      connected: Boolean(s.x_refresh_sealed),
      // Tokens saved under a different SOCIAL_SEAL_KEY (the key changed after
      // connecting) look connected but cannot be used: sign in again.
      locked: Boolean(s.x_refresh_sealed) && canSeal() && !open(s.x_refresh_sealed),
      username: s.x_username ?? null,
      scopes: s.x_scopes ?? null,
      balance: s.x_balance == null ? null : Number(s.x_balance),
      balanceAt: s.x_balance_at ?? null,
      refreshedAt: s.x_refreshed_at ?? null,
    },
  };
}

export async function saveSettings(db, input) {
  const current = await readSettings(db);
  const daily = { ...current.daily };
  for (const k of Object.keys(DEFAULT_DAILY)) {
    const v = input?.daily?.[k];
    if (!v) continue;
    const hour = Number(v.hour);
    const minute = Number(v.minute);
    const theme = v.theme ?? daily[k].theme;
    const look = normalizeStyle({ theme, mascot: v.mascot ?? daily[k].mascot, ink: v.ink ?? daily[k].ink });
    daily[k] = {
      enabled: Boolean(v.enabled),
      days: normalizeWindow(v.days ?? daily[k].days),
      // 'rotate' is the grid: resolved against the previous post when the recap is drawn.
      theme: theme === ROTATE ? ROTATE : look.theme,
      mascot: look.mascot,
      ink: look.ink,
      hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : daily[k].hour,
      minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : daily[k].minute,
      weekdays: normalizeWeekdays('weekdays' in v ? v.weekdays : daily[k].weekdays),
    };
  }
  const patch = { daily, updated_at: new Date().toISOString() };
  if (input?.formats) {
    const clock = (v, d) => {
      const hour = Number(v?.hour);
      const minute = Number(v?.minute);
      return { hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : d.hour, minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : d.minute };
    };
    const f = mergeFormats(current.formats);
    for (const k of Object.keys(SPORTS)) {
      const t = input.formats.tease?.[k];
      if (t) f.tease[k] = { enabled: Boolean(t.enabled), ...clock(t, f.tease[k]) };
      const n = input.formats.night?.[k];
      if (n) f.night[k] = { enabled: Boolean(n.enabled) };
    }
    for (const key of ['explainer', 'beat_close']) {
      const e = input.formats[key];
      if (!e) continue;
      const weekday = Number(e.weekday);
      f[key] = { ...f[key], enabled: Boolean(e.enabled), weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : f[key].weekday, ...clock(e, f[key]) };
    }
    if (input.formats.board) f.board = { enabled: Boolean(input.formats.board.enabled), ...clock(input.formats.board, f.board) };
    if (input.formats.preview) f.preview = { enabled: Boolean(input.formats.preview.enabled) };
    patch.formats = f;
  }
  if (typeof input?.xDailyEnabled === 'boolean') patch.x_daily_enabled = input.xDailyEnabled && Boolean(current.x_refresh_sealed);
  const { error } = await db.from('social_settings').upsert({ id: true, ...patch });
  if (error) throw new SocialError('save_failed', error.message);
  return readSettings(db);
}

// ── Instagram ──────────────────────────────────────────────────────────────

export async function instagramStatus(fetcher = fetch, { latest = false } = {}) {
  const creds = await getInstagramCredentials();
  if (!creds.accessToken || !creds.accountId) return { connected: false, problem: 'INSTAGRAM_ACCOUNT_ID or INSTAGRAM_ACCESS_TOKEN is not set in Vercel.' };
  let me;
  try {
    me = await instagramAccount(creds.accessToken, fetcher);
  } catch (e) {
    return { connected: false, problem: e?.message || 'Instagram did not answer.', daysLeft: creds.daysLeft };
  }
  const out = { connected: true, username: me.username, daysLeft: creds.daysLeft, source: creds.source, refreshedAt: creds.refreshedAt ?? null };
  if (me.userId && creds.accountId && me.userId !== creds.accountId) {
    return { ...out, connected: false, problem: `The token belongs to @${me.username}, not the account in INSTAGRAM_ACCOUNT_ID.` };
  }
  if (latest) out.latest = await instagramLatestMedia(creds.accessToken, me.userId || creds.accountId, fetcher).catch(() => null);
  return out;
}

// ── Connection report (both dashboards) ────────────────────────────────────

const ATTEMPT_FIELDS = 'id, title, lifecycle_status, response_stage, error_message, status_detail, origin, kind, created_at, updated_at, posted_at, ig_permalink, x_status, x_error, x_posted_at, x_post_id';

/**
 * Live Instagram check plus what the app's own records say: the last post the
 * app sent and the last attempt that did not go out, for each destination.
 * Asks X nothing (the X check is separate, see testX), so it is safe to repeat.
 */
export async function connectionReport(db, fetcher = fetch) {
  const settings = await readSettings(db);
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [instagram, igPosted, igFailed, igRecent, xPosted, xFailed] = await Promise.all([
    instagramStatus(fetcher, { latest: true }),
    db.from('social_posts').select(ATTEMPT_FIELDS).eq('lifecycle_status', 'posted').order('posted_at', { ascending: false, nullsFirst: false }).limit(1),
    db.from('social_posts').select(ATTEMPT_FIELDS).eq('lifecycle_status', 'failed').order('created_at', { ascending: false }).limit(1),
    db.from('social_posts').select('lifecycle_status, response_stage, error_message').in('lifecycle_status', ['posted', 'failed']).gte('created_at', since).limit(200),
    db.from('social_posts').select(ATTEMPT_FIELDS).eq('x_status', 'posted').order('x_posted_at', { ascending: false, nullsFirst: false }).limit(1),
    db.from('social_posts').select(ATTEMPT_FIELDS).eq('x_status', 'failed').order('updated_at', { ascending: false }).limit(1),
  ]);
  const recent = igRecent.data ?? [];
  return {
    checkedAt: new Date().toISOString(),
    instagram: {
      ...instagram,
      lastSent: igPosted.data?.[0] ?? null,
      lastFailed: igFailed.data?.[0] ?? null,
      recent: { posted: recent.filter((r) => r.lifecycle_status === 'posted').length, failed: recent.filter((r) => r.lifecycle_status === 'failed') },
    },
    x: {
      ...publicSettings(settings).x,
      lastSent: xPosted.data?.[0] ?? null,
      lastFailed: xFailed.data?.[0] ?? null,
    },
  };
}

/** "Test X": renews the token if due, asks X who we are and the credit balance. One X read each. */
export async function testX(db) {
  const settings = await readSettings(db);
  if (!settings.x_refresh_sealed) return { ok: false, problem: 'X is not connected yet.' };
  try {
    const token = await xAccessToken(db, settings);
    const me = await xMe(token);
    const credits = await checkXBalance(db, token).catch(() => null);
    return { ok: true, username: me.username, balance: credits?.total ?? null };
  } catch (e) {
    return { ok: false, problem: e?.message || 'X did not answer.' };
  }
}

// ── X connection ───────────────────────────────────────────────────────────

const X_EARLY_MS = 10 * 60_000;
const X_KEEPALIVE_MS = 7 * 86_400_000;

async function saveXTokens(db, tokens, extra = {}, previousRefresh = null) {
  const access = seal(tokens.accessToken);
  const refresh = seal(tokens.refreshToken);
  if (!access || !refresh) throw new SocialError('no_seal_key', 'SOCIAL_SEAL_KEY is not set, so the X tokens cannot be stored safely.');
  let q = db.from('social_settings').update({
    x_access_sealed: access, x_refresh_sealed: refresh, x_access_expires_at: tokens.expiresAt.toISOString(),
    x_refreshed_at: new Date().toISOString(), x_scopes: tokens.scopes.join(' ') || null, updated_at: new Date().toISOString(), ...extra,
  }).eq('id', true);
  if (previousRefresh) q = q.eq('x_refresh_sealed', previousRefresh);
  const { error } = await q;
  if (error) throw new SocialError('settings_unavailable', error.message);
}

function needXClient() {
  const client = xClient();
  if (!client) throw new SocialError('x_not_configured', 'X_CLIENT_ID and X_CLIENT_SECRET are not set in Vercel yet.');
  return client;
}

export const xRedirectUri = (origin) => `${String(origin).replace(/\/$/, '')}/api/social/x/callback`;

/** Starts "Connect with X": keeps a sealed state + PKCE verifier for 10 minutes and returns X's sign-in link. */
export async function startXConnect(db, origin) {
  const client = needXClient();
  if (!canSeal()) throw new SocialError('no_seal_key', 'SOCIAL_SEAL_KEY is not set, so the X tokens cannot be stored safely.');
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const { error } = await db.from('social_settings').upsert({ id: true, x_pending_sealed: seal(`${state}.${verifier}.${origin}`), x_pending_at: new Date().toISOString() });
  if (error) throw new SocialError('settings_unavailable', error.message);
  return xAuthorizeUrl(client, xRedirectUri(origin), state, challenge);
}

/** X sent the owner back: swap the code for tokens (only when the state matches the pending one). */
export async function finishXConnect(db, state, code) {
  const s = await readSettings(db);
  const pending = s.x_pending_sealed ? open(s.x_pending_sealed) : null;
  const fresh = s.x_pending_at && Date.now() - Date.parse(s.x_pending_at) < 10 * 60_000;
  await db.from('social_settings').update({ x_pending_sealed: null, x_pending_at: null }).eq('id', true);
  const [want, verifier, ...rest] = (pending ?? '').split('.');
  const origin = rest.join('.');
  if (!pending || !fresh || !want || !state || want.length !== state.length || want !== state) throw new SocialError('x_state', 'The X sign-in expired or did not match. Press Connect with X again.');
  const tokens = await exchangeXCode(needXClient(), code, xRedirectUri(origin), verifier);
  const me = await xMe(tokens.accessToken);
  await saveXTokens(db, tokens, { x_user_id: me.id, x_username: me.username });
  const credits = await xCredits(tokens.accessToken).catch(() => null);
  if (credits) await db.from('social_settings').update({ x_balance: credits.total, x_balance_at: new Date().toISOString() }).eq('id', true);
  return { username: me.username, credits };
}

export async function disconnectX(db) {
  await db.from('social_settings').update({
    x_access_sealed: null, x_refresh_sealed: null, x_access_expires_at: null, x_refreshed_at: null,
    x_user_id: null, x_username: null, x_scopes: null, x_daily_enabled: false, updated_at: new Date().toISOString(),
  }).eq('id', true);
}

/** A working X access token, refreshed (and the new pair saved) when it is about to run out. Null when not connected. */
export async function xAccessToken(db, settings, now = new Date(), force = false) {
  if (!settings.x_refresh_sealed) return null;
  const expires = settings.x_access_expires_at ? Date.parse(settings.x_access_expires_at) : 0;
  const current = settings.x_access_sealed ? open(settings.x_access_sealed) : null;
  if (!force && current && expires - now.getTime() > X_EARLY_MS) return current;
  const refresh = open(settings.x_refresh_sealed);
  if (!refresh) throw new SocialError('x_key', 'The saved X tokens cannot be opened (SOCIAL_SEAL_KEY changed?). Connect X again.');
  try {
    const tokens = await refreshXToken(needXClient(), refresh);
    await saveXTokens(db, tokens, {}, settings.x_refresh_sealed);
    return tokens.accessToken;
  } catch (e) {
    const again = await readSettings(db);
    if (again.x_refresh_sealed !== settings.x_refresh_sealed && again.x_access_sealed && Date.parse(again.x_access_expires_at ?? 0) - Date.now() > X_EARLY_MS) return open(again.x_access_sealed);
    if (e instanceof XError && e.unauthorized) throw new XError('refresh', 'X no longer accepts the saved refresh token. Connect X again from the dashboard.', 401);
    throw e;
  }
}

/** Refreshes once a week so the connection does not lapse when nothing is posted. */
export async function keepXAlive(db, settings, now) {
  if (!settings.x_refresh_sealed) return 'none';
  const last = settings.x_refreshed_at ? Date.parse(settings.x_refreshed_at) : 0;
  if (now.getTime() - last < X_KEEPALIVE_MS) return 'fresh';
  try {
    await xAccessToken(db, settings, now, true);
    return 'renewed';
  } catch {
    return 'failed';
  }
}

async function checkXBalance(db, token) {
  const c = await xCredits(token);
  await db.from('social_settings').update({ x_balance: c.total, x_balance_at: new Date().toISOString() }).eq('id', true);
  return c;
}

// ── Posts ──────────────────────────────────────────────────────────────────

const POST_FIELDS = 'id, lifecycle_status, title, caption, image_url, slide_urls, deck, kind, sport, slate_date, origin, scheduled_for, posted_at, published_media_id, ig_permalink, error_message, x_enabled, x_text, x_status, x_post_id, x_posted_at, x_error, response_stage, created_at, updated_at, content_studio_section';

export async function listPosts(db, limit = 90) {
  const { data, error } = await db.from('social_posts').select(POST_FIELDS).eq('content_studio_section', SECTION).order('created_at', { ascending: false }).limit(limit);
  if (error) throw new SocialError('list_failed', error.message);
  return data ?? [];
}

export async function getPost(db, id) {
  const { data } = await db.from('social_posts').select('*').eq('id', id).maybeSingle();
  return data ?? null;
}

/**
 * The grid look (Dec 2026): a daily post on 'rotate' takes the opposite
 * ground of the Instagram post just before it (posted, or scheduled earlier),
 * Midnight after a light post and Paper after a dark one, so the profile grid
 * reads as a checkerboard. With no earlier post it falls back to the calendar.
 */
export async function gridLook(db, style, sport, slateDate, shift = 0, at = new Date()) {
  if (style?.theme !== ROTATE) return resolveDailyStyle(style ?? {}, sport, slateDate, shift);
  const when = new Date(at ?? Date.now()).toISOString();
  const pick = (rows) => (rows ?? []).find((r) => r.deck?.style?.theme && r.deck?.sendInstagram !== false);
  const [posted, scheduled] = await Promise.all([
    db.from('social_posts').select('deck, posted_at').eq('lifecycle_status', 'posted').lt('posted_at', when).order('posted_at', { ascending: false }).limit(6),
    db.from('social_posts').select('deck, scheduled_for').eq('lifecycle_status', 'scheduled').lt('scheduled_for', when).order('scheduled_for', { ascending: false }).limit(6),
  ]).catch(() => [{}, {}]);
  const a = pick(posted?.data);
  const b = pick(scheduled?.data);
  const prev = a && b ? (Date.parse(b.scheduled_for) > Date.parse(a.posted_at) ? b : a) : a ?? b;
  if (!prev) return resolveDailyStyle(style, sport, slateDate, shift);
  return normalizeStyle({ ...style, theme: nextGround(prev.deck.style.theme), ink: 'auto' });
}

const given = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v != null && v !== ''));

// The Public Proof marks for this sport and ground (an explainer has no sport: NBA blue).
const proofFiles = (deck, light) => Object.fromEntries(['seal', 'receipt', 'avatar'].map((r) => [r, proofFile(r, deck.sport ?? 'nba', light)]));
const mascotFile = (cfg, style) => (style.mascot === '2d' ? cfg.mascot.replace('-3d', '-2d') : style.mascot === 'none' ? null : cfg.mascot);

/** Draws a deck's slides and uploads them. Returns [{ name, path, url }]. */
async function drawSlides(db, deck, fetcher) {
  const cfg = cfgFor(deck.sport);
  const style = normalizeStyle(deck.style);
  const folder = deck.kind === 'preview' ? 'preview' : deck.kind === 'board' ? 'board' : deck.kind === 'tease' ? 'tease' : deck.kind === 'explainer' ? 'explainer' : deck.kind === 'beat_close' ? 'beat-close' : deck.variant === 'night' ? 'night' : 'called-it';
  const [assets, logos] = await Promise.all([
    // An explainer belongs to no league, so it carries no league mark.
    loadBrandAssets(mascotFile(cfg, style), undefined, fetcher, deck.kind === 'explainer' || deck.kind === 'beat_close' ? null : cfg.leagueLogo ?? null, proofFiles(deck, palette(style.theme, style.ink).light)),
    loadLogos([...[...(deck.rows ?? []), ...(deck.best ?? []), ...(deck.short ?? [])].flatMap((r) => [r.away?.logo, r.home?.logo]), ...(deck.spotlights ?? []).flatMap((r) => [r.away?.logo, r.home?.logo]), ...(deck.teamSheet ?? []).map((t) => t.logo), deck.away?.logo, deck.home?.logo], fetcher),
  ]);
  const rendered = await renderHtmlSlides(slidesFor(deck, { ...assets, logos }, cfg));
  const stamp = `${Date.now()}-${randomBytes(3).toString('hex')}`;
  const slides = [];
  for (const s of rendered) {
    const path = `${folder}/${deck.kind === 'explainer' ? deck.topic : deck.sport}/${deck.slateDate}/${stamp}-${s.name}.jpg`;
    const { error } = await db.storage.from(BUCKET).upload(path, s.jpeg, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
    if (error) throw new SocialError('upload_failed', `Slide upload failed: ${error.message}`);
    slides.push({ name: s.name, path, url: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
  }
  return slides;
}

export const calledItTitle = (cfg, slateDate, days) => `Called It · ${cfg.label} · ${slateDate}${normalizeDays(days) > 1 ? ` · ${normalizeDays(days)} days` : ''}`;

/**
 * Builds a "Called It" post for one sport over the slate (days 1) or the 7
 * slates ending on it (days 7): grades, draws the slides in the chosen look,
 * uploads them and stores the post. Returns { post } or { skip, reason }.
 * origin "daily" records a skipped row when no market cleared the bar, so the
 * lineup checks each slate once.
 */
export async function createCalledItPost(db, { sport, slateDate, days = 1, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fetcher = fetch, log = () => {} }) {
  const cfg = cfgFor(sport);
  if (!cfg) throw new SocialError('bad_sport', `Unknown sport ${sport}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(slateDate))) throw new SocialError('bad_date', 'Pick a date.');
  // 'auto' (daily): last night, stretching to 2 or 3 days back when one night is too thin to celebrate.
  const spans = normalizeWindow(days) === AUTO_WINDOW ? AUTO_SPANS : [normalizeDays(days)];
  // 'rotate' (daily) takes the opposite ground of the post before it (gridLook).
  const look = await gridLook(db, style, sport, slateDate, 0, scheduledFor ?? new Date());
  // The merged recap (sport "all") grades every league by its own rules and draws one deck.
  const all = sport === ALL_KEY;
  const load = async (s) => (all ? Object.fromEntries(await Promise.all(SPORT_KEYS.map(async (k) => [k, await loadPicks(db, k, slateDate, s)]))) : loadPicks(db, sport, slateDate, s));
  const build = (p, s, teams) => (all
    ? buildAllDeck({ slateDate, picksBySport: p, teamsBySport: teams ?? {}, days: s, style: look })
    : buildDeck({ sport, slateDate, picks: p, teams: teams ?? new Map(), days: s, style: look }));
  let span = spans[0];
  let picks = all ? {} : [];
  let deck = { skip: 'no_picks' };
  for (const s of spans) {
    const p = await load(s);
    // Grade first without team names: most days that settle it, with no outside calls.
    const d = build(p, s, null);
    span = s;
    picks = p;
    deck = d;
    // Last night not graded yet: a longer window would only hide that.
    if (!d.skip || d.skip === 'not_graded_yet') break;
  }
  const title = calledItTitle(cfg, slateDate, span);
  const base = { platform: 'instagram', content_type: 'carousel', title, content_studio_section: SECTION, template_type: SECTION, generated_by: 'social_engine', triggered_by: origin === 'daily' ? 'cron_daily' : 'dashboard', kind: 'called_it', sport, slate_date: slateDate, origin };

  if (!deck.skip) {
    // Names and logos only for the leagues that made the deck.
    const teams = all
      ? Object.fromEntries(await Promise.all(deck.sports.map(async (k) => [k, await loadTeams(k, picks[k].map((p) => p.game_id), fetcher)])))
      : await loadTeams(sport, picks.map((p) => p.game_id), fetcher);
    deck = build(picks, span, teams);
  }
  if (deck.skip) {
    log('called_it_skip', { sport, slateDate, days: span, reason: deck.skip });
    if (origin === 'daily' && deck.skip === 'no_winning_market') {
      await db.from('social_posts').insert([{ ...base, lifecycle_status: 'skipped', error_message: `No market had a winning record over ${span === 1 ? 'the slate' : `the last ${span} days`}, so there is no post.` }]);
    }
    return { skip: deck.skip };
  }
  // Where the highlighted teams stand: best effort, never blocks the post.
  deck.teamSheet = all ? [] : await loadTeamSheet(sport, cfg.espn, highlightedTeams(deck.rows), fetcher).catch(() => []);

  const caption = buildCaption(deck);
  const xText = buildXText(deck);
  const problems = textProblems(caption, xText);
  if (problems.length) throw new SocialError('voice', `Caption uses banned phrasing: ${problems.join(', ')}`);

  const slides = await drawSlides(db, deck, fetcher);
  const row = {
    ...base,
    lifecycle_status: status,
    scheduled_for: scheduledFor ? new Date(scheduledFor).toISOString() : null,
    caption, caption_snapshot: caption, x_text: xText, x_enabled: Boolean(xEnabled),
    image_url: slides[0].url, image_snapshot_url: slides[0].url, slide_urls: slides,
    deck: { ...deck, sendInstagram: sendInstagram !== false, autoCaption: caption, autoXText: xText },
  };
  const { data, error } = await db.from('social_posts').insert([row]).select(POST_FIELDS).single();
  if (error) {
    // Another tick made the daily post for this slate first.
    if (/social_posts_called_it_once|duplicate key/i.test(error.message)) return { skip: 'already_made' };
    throw new SocialError('save_failed', error.message);
  }
  log('called_it_created', { sport, slateDate, days: span, id: data.id, slides: slides.length, status });
  return { post: data };
}

/** New colours or mascot on the same results: redraws the slides only. Text and schedule stay. */
export async function restylePost(db, id, style, fetcher = fetch) {
  const post = await getPost(db, id);
  if (!post || !FORMATS[post.kind] || !post.deck?.kind) throw new SocialError('not_found', 'This post has no slides to redraw.');
  if (!['draft', 'scheduled', 'failed'].includes(post.lifecycle_status) || post.x_status === 'posted') throw new SocialError('posted', 'A post that went out stays as it is.');
  const deck = { ...post.deck, style: normalizeStyle({ ...post.deck.style, ...given(style) }) };
  const slides = await drawSlides(db, deck, fetcher);
  const { data, error } = await db.from('social_posts').update({
    deck, slide_urls: slides, image_url: slides[0].url, image_snapshot_url: slides[0].url, updated_at: new Date().toISOString(),
  }).eq('id', id).in('lifecycle_status', ['draft', 'scheduled', 'failed']).select(POST_FIELDS).maybeSingle();
  if (error || !data) {
    await db.storage.from(BUCKET).remove(slides.map((x) => x.path));
    throw new SocialError('save_failed', error?.message || 'The post changed while it was being redrawn. Reload and try again.');
  }
  const old = (post.slide_urls ?? []).map((x) => x.path).filter(Boolean);
  if (old.length) await db.storage.from(BUCKET).remove(old);
  return { post: data };
}

/** Where a post goes: Instagram, X, or both. At least one must stay on. */
export async function setPostDestinations(db, id, { instagram, x }) {
  const post = await getPost(db, id);
  if (!post) throw new SocialError('not_found', 'Post not found.');
  if (!['draft', 'scheduled', 'failed'].includes(post.lifecycle_status)) throw new SocialError('posted', 'This post has already gone out.');
  const ig = instagram !== false;
  const toX = Boolean(x);
  if (!ig && !toX) throw new SocialError('no_destination', 'Keep at least one of Instagram or X ticked.');
  const { error } = await db.from('social_posts').update({ deck: { ...(post.deck ?? {}), sendInstagram: ig }, x_enabled: toX, updated_at: new Date().toISOString() })
    .eq('id', id).in('lifecycle_status', ['draft', 'scheduled', 'failed']);
  if (error) throw new SocialError('save_failed', error.message);
}

export async function updatePostText(db, id, { caption, xText }) {
  const patch = { updated_at: new Date().toISOString() };
  if (typeof caption === 'string') {
    if (!caption.trim() || caption.length > 2200) throw new SocialError('bad_caption', 'The caption must be 1 to 2,200 characters.');
    const issues = textProblems(caption, '');
    if (issues.length) throw new SocialError('voice', `Caption uses banned phrasing: ${issues.join(', ')}`);
    patch.caption = caption;
    patch.caption_snapshot = caption;
  }
  if (typeof xText === 'string') {
    const post = await getPost(db, id);
    const parts = post?.kind === 'explainer' ? splitThread(xText) : [xText];
    if (parts.some((t) => xLength(t) > X_TEXT_LIMIT)) throw new SocialError('bad_x_text', parts.length > 1 ? `A post in the thread is over ${X_TEXT_LIMIT} characters as X counts them.` : `The X text is over ${X_TEXT_LIMIT} characters as X counts them.`);
    const xIssues = textProblems('', xText);
    if (xIssues.length) throw new SocialError('voice', `The X text uses banned phrasing: ${xIssues.join(', ')}`);
    patch.x_text = xText;
  }
  const { error } = await db.from('social_posts').update(patch).eq('id', id).in('lifecycle_status', ['draft', 'scheduled', 'failed']);
  if (error) throw new SocialError('save_failed', error.message);
}

export async function setPostStatus(db, id, status, scheduledFor = null) {
  if (!['draft', 'scheduled', 'skipped'].includes(status)) throw new SocialError('bad_status', 'Unknown status.');
  if (status === 'scheduled' && !(scheduledFor instanceof Date && !Number.isNaN(scheduledFor.getTime()))) throw new SocialError('bad_time', 'Pick a time.');
  const { error } = await db.from('social_posts').update({ lifecycle_status: status, scheduled_for: status === 'scheduled' ? scheduledFor.toISOString() : null, error_message: null, updated_at: new Date().toISOString() })
    .eq('id', id).in('lifecycle_status', ['draft', 'scheduled', 'failed', 'skipped']);
  if (error) throw new SocialError('save_failed', error.message);
}

export async function setPostX(db, id, enabled) {
  const { error } = await db.from('social_posts').update({ x_enabled: Boolean(enabled), updated_at: new Date().toISOString() }).eq('id', id).or('x_status.is.null,x_status.eq.failed');
  if (error) throw new SocialError('save_failed', error.message);
}

/** Deletes a post that never went out (and its slide files). Posted ones stay as the record. */
export async function deletePost(db, id) {
  const post = await getPost(db, id);
  if (!post) return;
  if (post.lifecycle_status === 'posted' || post.lifecycle_status === 'publishing' || post.x_status === 'posted') throw new SocialError('posted', 'A post that went out stays in the record.');
  // A daily recap is kept as skipped, or the lineup would make it again on the next run.
  if (post.origin === 'daily') return setPostStatus(db, id, 'skipped');
  const paths = (post.slide_urls ?? []).map((s) => s.path).filter(Boolean);
  if (paths.length) await db.storage.from(BUCKET).remove(paths);
  await db.from('social_posts').delete().eq('id', id);
}

/** Sends one claimed post ("publishing") to Instagram and records the outcome. Never throws. */
export async function publishPost(db, post, fetcher = fetch) {
  const finish = async (patch) => {
    const { data } = await db.from('social_posts').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', post.id).select(POST_FIELDS).single();
    return data ?? { ...post, ...patch };
  };
  try {
    const creds = await getInstagramCredentials();
    const urls = (post.slide_urls ?? []).map((s) => s.url);
    const r = await publishCarousel({ userId: creds.accountId, token: creds.accessToken, imageUrls: urls, caption: post.caption }, { fetcher });
    return finish({ lifecycle_status: 'posted', posted_at: new Date().toISOString(), published_media_id: r.mediaId, ig_permalink: r.permalink, error_message: r.commentError ? `Posted. First comment failed: ${r.commentError}` : null, response_stage: 'published' });
  } catch (e) {
    const msg = e instanceof InstagramError ? e.message : `Instagram publishing failed: ${e?.message || e}`;
    return finish({ lifecycle_status: 'failed', error_message: `${msg} Nothing was posted to Instagram.`.slice(0, 500), response_stage: e?.step || 'publish' });
  }
}

/**
 * Sends a claimed ("publishing") post where it is meant to go: Instagram
 * unless its Instagram box is unticked, then X when X is on. X goes out even
 * when Instagram did not take the post. An X-only post is "posted" only when
 * X took it. Never throws.
 */
export async function sendClaimedPost(db, claimed, fetcher = fetch) {
  const toInstagram = claimed.deck?.sendInstagram !== false;
  let done = claimed;
  if (toInstagram) done = await publishPost(db, claimed, fetcher);
  if (!toInstagram && !claimed.x_enabled) {
    const { data } = await db.from('social_posts').update({ lifecycle_status: 'failed', error_message: 'Neither Instagram nor X is ticked, so nothing was sent.', updated_at: new Date().toISOString() }).eq('id', claimed.id).select(POST_FIELDS).single();
    return data ?? done;
  }
  if (claimed.x_enabled) {
    const x = await publishToX(db, claimed.id, { retryFailed: true, fetcher });
    if (!toInstagram) {
      const ok = x?.x_status === 'posted';
      const { data } = await db.from('social_posts').update(ok
        ? { lifecycle_status: 'posted', posted_at: new Date().toISOString(), response_stage: 'x_only', error_message: null, updated_at: new Date().toISOString() }
        : { lifecycle_status: 'failed', response_stage: 'x_only', error_message: 'X did not take this X-only post (details under X). Nothing went to Instagram.', updated_at: new Date().toISOString() })
        .eq('id', claimed.id).select(POST_FIELDS).single();
      return data ?? done;
    }
    if (x) done = { ...done, x_status: x.x_status, x_post_id: x.x_post_id, x_error: x.x_error, x_posted_at: x.x_posted_at };
  }
  return done;
}

/** "Post now" from the dashboard: claims the post, then sends it (Instagram and/or X). */
export async function publishNow(db, id, fetcher = fetch) {
  const { data: claimed } = await db.from('social_posts').update({ lifecycle_status: 'publishing', updated_at: new Date().toISOString() })
    .eq('id', id).in('lifecycle_status', ['draft', 'scheduled', 'failed']).select('*').maybeSingle();
  if (!claimed) throw new SocialError('not_postable', 'This post is already going out or has gone out.');
  return sendClaimedPost(db, claimed, fetcher);
}

/**
 * Sends a post to X: up to four slides and its X text. Claims the post first
 * (x_status "posting"), so it cannot go out twice; a failed one goes again only
 * when the owner asks (retryFailed). Records the outcome and never throws.
 */
export async function publishToX(db, postId, { retryFailed = false, fetcher = fetch } = {}) {
  const stale = new Date(Date.now() - 15 * 60_000).toISOString();
  let claim = db.from('social_posts').update({ x_status: 'posting', x_error: null, updated_at: new Date().toISOString() }).eq('id', postId);
  claim = retryFailed ? claim.or(`x_status.is.null,x_status.eq.failed,and(x_status.eq.posting,updated_at.lt.${stale})`) : claim.is('x_status', null);
  const { data: post } = await claim.select('*').maybeSingle();
  if (!post) return null;
  const finish = async (patch) => {
    const { data } = await db.from('social_posts').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', post.id).select(POST_FIELDS).single();
    return data ?? { ...post, ...patch };
  };
  const fail = (m) => finish({ x_status: 'failed', x_error: String(m).slice(0, 500) });
  let sent = false;
  try {
    const settings = await readSettings(db);
    const token = await xAccessToken(db, settings);
    if (!token) return fail('X is not connected. Nothing was posted to X.');
    const credits = await checkXBalance(db, token).catch(() => null);
    if (credits && credits.total < X_COST_WITH_LINK) return fail(`X credit balance is $${credits.total.toFixed(2)}, below the $${X_COST_WITH_LINK.toFixed(2)} a post costs. Nothing was posted. Add credit in the X Developer Console.`);
    const text = post.x_text?.trim() || (post.deck?.kind === 'called_it' ? buildXText(post.deck) : post.title);
    // An explainer is a thread: the first post carries the slides, the rest are replies to it.
    const parts = post.kind === 'explainer' ? splitThread(text) : [text];
    if (!parts.length) return fail('The X text is empty. Nothing was posted to X.');
    const long = parts.findIndex((t) => xLength(t) > X_TEXT_LIMIT);
    if (long >= 0) return fail(`Post ${long + 1} of the thread is over ${X_TEXT_LIMIT} characters. Shorten it, then try again. Nothing was posted to X.`);
    const slides = post.slide_urls ?? [];
    const names = pickXSlides(slides.map((s) => s.name));
    const mediaIds = [];
    for (const name of names) {
      const s = slides.find((x) => x.name === name);
      const res = await fetcher(s.url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (!res?.ok) return fail('A slide file could not be read. Rebuild the post, then try again. Nothing was posted to X.');
      // Full 4:5 slides: X shows them edge to edge when opened (padding to a square letterboxed them).
      mediaIds.push(await uploadXImage(token, Buffer.from(await res.arrayBuffer()), fetcher));
    }
    sent = true;
    const created = await createXPost(token, parts[0], mediaIds, fetcher);
    let last = created.id;
    let threadNote = null;
    for (let i = 1; i < parts.length; i++) {
      try {
        last = (await createXReply(token, parts[i], last, fetcher)).id;
      } catch (e) {
        // The first post is live; say how far the thread got instead of calling the whole send failed.
        threadNote = `The thread stopped after post ${i} of ${parts.length}: ${e instanceof XError ? e.message : 'X did not take the reply'}. The first ${i === 1 ? 'post is' : `${i} posts are`} live on X.`;
        break;
      }
    }
    await checkXBalance(db, token).catch(() => null);
    return finish({ x_status: 'posted', x_post_id: created.id, x_posted_at: new Date().toISOString(), x_error: threadNote });
  } catch (e) {
    const msg = e instanceof XError || e instanceof SocialError ? e.message : 'X publishing failed.';
    if (e instanceof XError && e.step === 'image' && /media\.write|scope|forbidden/i.test(e.message)) return fail(`X refused the images: the token lacks media.write. Connect with X again. Nothing was posted to X. (${msg})`);
    if (sent && e instanceof XError && e.message.endsWith('network error')) return fail('X did not answer when the post was sent, so it may or may not be live. Check the X account before trying again.');
    return fail(sent ? msg : `${msg} Nothing was posted to X.`);
  }
}

/** Draws a post again from today's data (replacing a draft, failed or skipped one). Text edits are lost. */
export async function rebuildPost(db, id, opts = {}) {
  const post = await getPost(db, id);
  if (!post || !FORMATS[post.kind]) throw new SocialError('not_found', 'This post cannot be rebuilt.');
  if (!['draft', 'failed', 'skipped', 'scheduled'].includes(post.lifecycle_status) || post.x_status === 'posted') throw new SocialError('posted', 'A post that went out stays as it is.');
  const paths = (post.slide_urls ?? []).map((s) => s.path).filter(Boolean);
  await db.from('social_posts').delete().eq('id', id);
  if (paths.length) await db.storage.from(BUCKET).remove(paths);
  const keepSchedule = post.lifecycle_status === 'scheduled' && post.scheduled_for;
  const common = {
    sport: post.sport, slateDate: post.slate_date, origin: post.origin,
    style: { ...(post.deck?.style ?? {}), ...given(opts.style) }, sendInstagram: post.deck?.sendInstagram !== false,
    status: keepSchedule ? 'scheduled' : 'draft', scheduledFor: keepSchedule ? post.scheduled_for : null,
    xEnabled: post.x_enabled, fetcher: opts.fetcher, log: opts.log,
  };
  if (post.kind === 'tease') return createTeasePost(db, common);
  if (post.kind === 'night') return createNightPost(db, { ...common, force: true });
  if (post.kind === 'explainer') return createExplainerPost(db, { ...common, topic: post.deck?.topic });
  if (post.kind === 'beat_close') return createBeatClosePost(db, common);
  if (post.kind === 'board') return createBoardPost(db, { ...common, fallback: false });
  if (post.kind === 'preview') return createPreviewPost(db, { ...common, gameId: post.deck?.gameId });
  return createCalledItPost(db, { ...common, days: opts.days ?? post.deck?.days ?? 1 });
}

// ── The other formats ──────────────────────────────────────────────────────

const FOLDER = { tease: 'Top play', night: 'Final tonight', explainer: 'Explainer', beat_close: 'Beat the Close', board: 'Top 5', preview: 'Game preview' };

/** Checks the text, draws the slides and stores one post of any format. */
async function storePost(db, { kind, sport, slateDate, title, deck, caption, xText, origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log }) {
  const problems = textProblems(caption, xText);
  if (problems.length) throw new SocialError('voice', `Caption uses banned phrasing: ${problems.join(', ')}`);
  const slides = await drawSlides(db, deck, fetcher);
  const row = {
    platform: 'instagram', content_type: 'carousel', title, content_studio_section: SECTION, template_type: SECTION, generated_by: 'social_engine',
    triggered_by: origin === 'daily' ? 'cron_daily' : 'dashboard', kind, sport, slate_date: slateDate, origin,
    lifecycle_status: status, scheduled_for: scheduledFor ? new Date(scheduledFor).toISOString() : null,
    caption, caption_snapshot: caption, x_text: xText, x_enabled: Boolean(xEnabled),
    image_url: slides[0].url, image_snapshot_url: slides[0].url, slide_urls: slides,
    deck: { ...deck, sendInstagram: sendInstagram !== false, autoCaption: caption, autoXText: xText },
  };
  const { data, error } = await db.from('social_posts').insert([row]).select(POST_FIELDS).single();
  if (error) {
    await db.storage.from(BUCKET).remove(slides.map((x) => x.path));
    if (/social_posts_format_once|duplicate key/i.test(error.message)) return { skip: 'already_made' };
    throw new SocialError('save_failed', error.message);
  }
  log(`${kind}_created`, { sport, slateDate, id: data.id, slides: slides.length, status });
  return { post: data };
}

/** Records why an automatic post was not made, so the job asks once per slate. */
async function recordSkip(db, { kind, sport, slateDate, title, message }) {
  await db.from('social_posts').insert([{
    platform: 'instagram', content_type: 'carousel', title, content_studio_section: SECTION, template_type: SECTION, generated_by: 'social_engine', triggered_by: 'cron_daily',
    kind, sport, slate_date: slateDate, origin: 'daily', lifecycle_status: 'skipped', error_message: message,
  }]);
}

const checkSlate = (cfg, slateDate) => {
  if (!cfg) throw new SocialError('bad_sport', 'Unknown sport.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(slateDate))) throw new SocialError('bad_date', 'Pick a date.');
};
const dayBefore = (slateDate) => {
  const d = new Date(`${slateDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * "Tonight's top play is locked": the slate's highest-rated recommended pick
 * that has not started. Names the game and the market only. Returns { post }
 * or { skip } when the board has no recommended pick left to tease.
 */
export async function createTeasePost(db, { sport, slateDate, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fetcher = fetch, log = () => {}, now = new Date() }) {
  const cfg = SPORTS[sport];
  checkSlate(cfg, slateDate);
  const title = `${FOLDER.tease} · ${cfg.label} · ${slateDate}`;
  const board = await loadTonight(db, sport, slateDate, CALL_TIERS);
  const pick = chooseTease(board, now);
  if (!pick) {
    log('tease_skip', { sport, slateDate, reason: 'no_recommended_pick' });
    if (origin === 'daily') await recordSkip(db, { kind: 'tease', sport, slateDate, title, message: 'No recommended pick was on the board that had not started, so there is no tease.' });
    return { skip: 'no_recommended_pick' };
  }
  const [teams, week] = await Promise.all([
    loadTeams(sport, [pick.game_id], fetcher),
    loadPicks(db, sport, dayBefore(slateDate), 7).catch(() => []),
  ]);
  const deck = buildTeaseDeck({ sport, slateDate, pick, gamePicks: board.filter((p) => String(p.game_id) === String(pick.game_id)), teams, proof: teaseProof(week, pick.market_type, cfg), style: await gridLook(db, style, sport, slateDate, FORMATS.tease.shift, scheduledFor ?? now), now });
  return storePost(db, { kind: 'tease', sport, slateDate, title, deck, caption: buildTeaseCaption(deck), xText: buildTeaseXText(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}

/**
 * The same-night result: once every game with a pick is final on ESPN, the
 * slate is graded here and drawn as a short recap. Same bar as the morning
 * recap: no winning market, no post. `force` skips the "late enough" check
 * (the dashboard's Make button).
 */
export async function createNightPost(db, { sport, slateDate, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, force = false, fetcher = fetch, log = () => {}, now = new Date() }) {
  const cfg = SPORTS[sport];
  checkSlate(cfg, slateDate);
  const title = `${FOLDER.night} · ${cfg.label} · ${slateDate}`;
  const loaded = await loadPicks(db, sport, slateDate, 1);
  if (!loaded.length) return { skip: 'no_picks' };
  if (!force && !slateCouldBeFinal(loaded, now)) return { skip: 'games_not_final' };
  const teams = await loadTeams(sport, loaded.map((p) => p.game_id), fetcher);
  const { picks, waiting } = gradeSlate(loaded, teams);
  if (waiting) return { skip: 'games_not_final' };
  const deck = buildDeck({ sport, slateDate, picks, teams, days: 1, style: await gridLook(db, style, sport, slateDate, FORMATS.night.shift, scheduledFor ?? new Date()), variant: 'night' });
  if (deck.skip) {
    log('night_skip', { sport, slateDate, reason: deck.skip });
    if (origin === 'daily' && deck.skip === 'no_winning_market') await recordSkip(db, { kind: 'night', sport, slateDate, title, message: 'No market had a winning record tonight, so there is no post.' });
    return { skip: deck.skip };
  }
  return storePost(db, { kind: 'night', sport, slateDate, title, deck, caption: buildCaption(deck), xText: buildXText(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}

/** One explainer: an Instagram carousel and an X thread on how the picks work. */
export async function createExplainerPost(db, { topic, slateDate, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fetcher = fetch, log = () => {}, now = new Date() }) {
  topic = explainerKey(topic);
  if (!EXPLAINERS[topic]) throw new SocialError('bad_topic', 'Pick a topic.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(slateDate)) ? slateDate : now.toISOString().slice(0, 10);
  const deck = buildExplainerDeck({ topic, slateDate: date, style: await gridLook(db, style, 'nba', date, FORMATS.explainer.shift, scheduledFor ?? now), now });
  return storePost(db, { kind: 'explainer', sport: null, slateDate: date, title: `${FOLDER.explainer} · ${EXPLAINERS[topic].label}`, deck, caption: buildExplainerCaption(deck), xText: buildExplainerThread(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}

/** The topic for the next automatic explainer: the one after the latest made. */
export async function upcomingExplainer(db) {
  const { data } = await db.from('social_posts').select('deck').eq('kind', 'explainer').order('created_at', { ascending: false }).limit(1);
  return nextExplainer(explainerKey(data?.[0]?.deck?.topic ?? null));
}

/**
 * Beat the Close (weekly): recommended spreads and totals over the 7 slates
 * ending on slateDate, locked line vs closing line, across every sport.
 * Returns { post } or { skip } when the week does not clear the bar.
 */
export async function createBeatClosePost(db, { slateDate, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fetcher = fetch, log = () => {}, now = new Date() }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(slateDate))) throw new SocialError('bad_date', 'Pick a date.');
  const title = `${FOLDER.beat_close} · ${slateDate}`;
  const picks = await loadClosePicks(db, slateDate);
  // Grade the bar first without team names, so a skipped week makes no outside calls.
  const first = buildBeatCloseDeck({ slateDate, picks, now });
  if (first.skip) {
    log('beat_close_skip', { slateDate, reason: first.skip, picks: picks.length });
    if (origin === 'daily') {
      await db.from('social_posts').insert([{
        platform: 'instagram', content_type: 'carousel', title, content_studio_section: SECTION, template_type: SECTION, generated_by: 'social_engine', triggered_by: 'cron_daily',
        kind: 'beat_close', sport: null, slate_date: slateDate, origin: 'daily', lifecycle_status: 'skipped',
        error_message: first.skip === 'did_not_beat_close' ? 'More recommended picks closed on a worse number than a better one this week, so there is no post.' : 'Too few recommended spreads and totals had a closing line this week, so there is no post.',
      }]);
    }
    return { skip: first.skip };
  }
  // Team names and logos only for the picks the slides show.
  const shown = [...first.best, ...first.short];
  const teamsBySport = {};
  await Promise.all([...new Set(shown.map((r) => r.sport))].map(async (sp) => {
    teamsBySport[sp] = await loadTeams(sp, picks.filter((p) => p.sport === sp && shown.some((r) => r.id === p.id)).map((p) => p.game_id), fetcher);
  }));
  const look = await gridLook(db, style, first.sport, slateDate, FORMATS.beat_close.shift, scheduledFor ?? now);
  const deck = buildBeatCloseDeck({ slateDate, picks, teamsBySport, style: look, now });
  return storePost(db, { kind: 'beat_close', sport: null, slateDate, title, deck, caption: buildBeatCloseCaption(deck), xText: buildBeatCloseXText(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}

/**
 * The Top 5 (daily hero): today's highest-rated recommended picks across
 * every sport, ranked, as of the time the post goes out. Returns { post } or
 * { skip }. With fewer than MIN_BOARD picks there is no board; when
 * `fallback` is on (the daily job) the single top play is posted in its
 * place, so a thin day still gets its one forward-looking post.
 */
export async function createBoardPost(db, { slateDate, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fallback = false, fetcher = fetch, log = () => {}, now = new Date() }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(slateDate))) throw new SocialError('bad_date', 'Pick a date.');
  const title = `${FOLDER.board} · ${slateDate}`;
  const at = scheduledFor ? new Date(scheduledFor) : now;
  const chosen = chooseBoard(await loadBoardPicks(db, slateDate), slateDate, at);
  if (chosen.length < MIN_BOARD) {
    const skip = chosen.length ? 'board_too_thin' : 'no_recommended_pick';
    log('board_skip', { slateDate, reason: skip, picks: chosen.length });
    if (origin === 'daily') {
      await recordSkip(db, { kind: 'board', sport: null, slateDate, title, message: chosen.length
        ? `Only ${chosen.length} recommended pick${chosen.length > 1 ? 's were' : ' was'} left on today's board (a Top 5 needs ${MIN_BOARD}), so the single top play was lined up in its place.`
        : 'No recommended pick was on today\'s board that had not started, so there is no post.' });
    }
    if (fallback && chosen.length) {
      const r = await createTeasePost(db, { sport: chosen[0].sport, slateDate: chosen[0].slate_date ?? slateDate, style, sendInstagram, origin, status, scheduledFor, xEnabled, fetcher, log, now: at }).catch(() => null);
      if (r?.post) return r;
    }
    return { skip };
  }
  const sports = [...new Set(chosen.map((p) => p.sport))];
  const teamsBySport = {};
  const week = [];
  const yesterday = new Date(`${slateDate}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  await Promise.all([
    ...sports.map(async (sp) => { teamsBySport[sp] = await loadTeams(sp, chosen.filter((p) => p.sport === sp).map((p) => p.game_id), fetcher); }),
    ...SPORT_KEYS.map(async (sp) => { week.push(...await loadPicks(db, sp, yesterday.toISOString().slice(0, 10), 7).catch(() => [])); }),
  ]);
  const look = await gridLook(db, style, chosen[0].sport, slateDate, FORMATS.board.shift, scheduledFor ?? now);
  const deck = buildBoardDeck({ date: slateDate, picks: chosen, teamsBySport, proof: boardProof(week), style: look, now });
  return storePost(db, { kind: 'board', sport: null, slateDate, title, deck, caption: buildBoardCaption(deck), xText: buildBoardXText(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}

/**
 * The NFL board's games. `fresh` builds the board the way the site does, so a
 * post carries the numbers as they are now; the dashboard's picker only needs
 * the last board that was built.
 */
/** Each game with the board's early picks for it (calls made at the opening number). */
const withEarly = (board) => (board?.byGame ?? []).map((g) => ({ ...g, early: (board.early ?? []).filter((e) => String(e.gameId) === String(g.gameId)) }));

async function loadNflGames({ fresh = true } = {}) {
  const { getLatestNflPicksBoard, buildNflPicksBoard } = await import('../nflPicksBuilder.js');
  if (!fresh) {
    const latest = await getLatestNflPicksBoard().catch(() => null);
    if (latest?.byGame?.length) return withEarly(latest);
  }
  const { board } = await buildNflPicksBoard();
  return withEarly(board);
}

/** This week's NFL games for the dashboard's picker: [{ gameId, label, startTime, marquee }]. */
export async function listPreviewGames({ now = new Date(), loadGames = loadNflGames } = {}) {
  const games = (await loadGames({ fresh: false })).filter((g) => Date.parse(g.startTime) > now.getTime());
  return games.sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime)).map((g) => ({
    gameId: String(g.gameId), startTime: g.startTime,
    label: `${g.awayTeam.shortName} at ${g.homeTeam.shortName} · ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(g.startTime))} PT`,
  }));
}

/**
 * "Game preview": one NFL game broken down from the board's own data. With a
 * gameId it previews that game; without, the slate date's marquee game (the
 * one alone in its window, the night game first). Returns { post } or { skip }.
 */
export async function createPreviewPost(db, { slateDate, gameId = null, style = null, sendInstagram = true, origin = 'manual', status = 'draft', scheduledFor = null, xEnabled = false, fetcher = fetch, log = () => {}, now = new Date(), loadGames = loadNflGames }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(slateDate))) throw new SocialError('bad_date', 'Pick a date.');
  const at = scheduledFor ? new Date(scheduledFor) : now;
  const game = choosePreviewGame(await loadGames(), slateDate, { gameId, now: at });
  if (!game) {
    log('preview_skip', { slateDate, reason: 'no_marquee_game' });
    return { skip: 'no_marquee_game' };
  }
  const teams = await loadTeams('nfl', [game.gameId], fetcher).catch(() => new Map());
  const look = await gridLook(db, style, 'nfl', slateDate, FORMATS.preview.shift, scheduledFor ?? now);
  const deck = buildPreviewDeck({ game, espn: teams.get(String(game.gameId)) ?? null, date: slateDate, style: look, now });
  if (deck.skip) {
    log('preview_skip', { slateDate, reason: deck.skip });
    return { skip: deck.skip };
  }
  const title = `${FOLDER.preview} · ${deck.name} · ${slateDate}`;
  return storePost(db, { kind: 'preview', sport: 'nfl', slateDate, title, deck, caption: buildPreviewCaption(deck), xText: buildPreviewXText(deck), origin, status, scheduledFor, xEnabled, sendInstagram, fetcher, log });
}
