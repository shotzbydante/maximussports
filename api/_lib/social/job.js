/**
 * The social job, run every 10 minutes by Vercel Cron (api/cron/social/run.js),
 * modeled on Politique's lib/social/job.ts:
 *   1. keeps the X connection alive (weekly refresh),
 *   2. publishes one post whose time has come (Instagram, then X when on),
 *   3. lines up the daily "Called It" recap for each sport once last night's
 *      picks are graded: scheduled at the sport's time when that sport's daily
 *      post is on, otherwise left as a draft for the owner to review.
 * It only sends what is already "scheduled". Turning a sport on, or scheduling
 * a draft, is the owner's own action in the dashboard.
 */
import { AUTO_WINDOW, cadenceSpan, normalizeWeekdays } from '../../../src/features/social/calledItStyle.js';
import { ALL_KEY, SPORT_KEYS } from './calledIt.js';
import { localDate, todayAt, zonedParts } from './clock.js';
import { createBeatClosePost, createBoardPost, createCalledItPost, createPreviewPost, createExplainerPost, createNightPost, createTeasePost, keepXAlive, readSettings, sendClaimedPost, upcomingExplainer } from './store.js';

/** A scheduled post this late is not sent: yesterday's missed post must not surprise anyone today. */
export const MAX_LATE_MS = 6 * 3_600_000;
/** Settle and scorecard crons finish by 10:45 UTC; recaps are drawn from 3 AM Pacific. */
export const PREP_HOUR = 3;
const PUBLISH_MS = 150_000;
const BUILD_MS = 90_000;

/**
 * Which sport needs its recap drawn now, if any: past the prep hour, the
 * sport has no daily row for yesterday's slate, and its post time (when on)
 * has not passed yet. Pure.
 */
export function lineupNeeds({ now, settings, made }) {
  const tz = settings.time_zone || 'America/Los_Angeles';
  const prepAt = todayAt(now, PREP_HOUR, 0, tz);
  if (now < prepAt) return [];
  const slate = localDate(now, tz, -1);
  const weekday = new Date(`${localDate(now, tz, 0)}T12:00:00Z`).getUTCDay();
  // A sport on a twice-weekly (or weekly) cadence has no recap at all on its off days.
  const onToday = (sport) => {
    const w = normalizeWeekdays(settings.daily?.[sport]?.weekdays);
    return !w || w.includes(weekday);
  };
  // The merged recap replaces the per-sport ones while it is on: one receipts post a morning.
  const keys = settings.daily?.[ALL_KEY]?.enabled ? [ALL_KEY] : SPORT_KEYS;
  return keys.filter((sport) => onToday(sport) && !made.has(`${sport}|${slate}`)).map((sport) => {
    const d = settings.daily?.[sport] ?? {};
    const slot = todayAt(now, d.hour ?? 10, d.minute ?? 0, tz);
    // Turned on, but the slot is close or gone: make a draft instead of a surprise late post.
    const schedule = Boolean(d.enabled) && slot.getTime() - now.getTime() > 5 * 60_000;
    // 'auto' on a cadence covers every slate since the previous posting day (Mon: Thu-Sun, Thu: Mon-Wed).
    const w = normalizeWeekdays(d.weekdays);
    const days = w && (d.days ?? AUTO_WINDOW) === AUTO_WINDOW ? cadenceSpan(w, weekday) : d.days ?? 1;
    return { sport, slateDate: slate, schedule, slot, days };
  });
}

/** A tease or explainer is made from 10 minutes before its time until an hour after; later than that it is skipped for the day. */
const SLOT_EARLY_MS = 10 * 60_000;
const SLOT_LATE_MS = 60 * 60_000;
/** The same-night result is looked for from 5 PM until 3 AM Pacific. */
const NIGHT_FROM_HOUR = 17;
const NIGHT_UNTIL_HOUR = 3;

/** The slate "tonight" belongs to: the local date four hours ago, so 1 AM still means last night. */
export const nightSlate = (now, tz) => localDate(new Date(now.getTime() - 4 * 3_600_000), tz, 0);

/**
 * The daily hero post. On a day with a marquee NFL game (and the preview
 * automation on) it is that game's preview; otherwise, or when the preview
 * cannot be made, The Top 5.
 */
async function heroPost(db, need, common) {
  if (need.preview) {
    const r = await createPreviewPost(db, common).catch((e) => { common.log?.('preview_failed', { message: String(e?.message || e).slice(0, 300) }); return null; });
    if (r?.post) return r;
  }
  return createBoardPost(db, { ...common, fallback: true });
}

/**
 * Which of the other formats is due now, for the automations that are turned
 * on: [{ kind, sport?, slateDate, at }]. `made` holds "kind|sport|slate" for
 * rows that already exist. Nothing is due for a format that is off. Pure.
 */
export function formatNeeds({ now, settings, made }) {
  const tz = settings.time_zone || 'America/Los_Angeles';
  const f = settings.formats ?? {};
  const today = localDate(now, tz, 0);
  const out = [];
  const inSlot = (slot) => now.getTime() >= slot.getTime() - SLOT_EARLY_MS && now.getTime() - slot.getTime() < SLOT_LATE_MS;
  const later = (slot) => (slot.getTime() > now.getTime() ? slot : now);
  for (const sport of SPORT_KEYS) {
    const t = f.tease?.[sport];
    if (t?.enabled && !made.has(`tease|${sport}|${today}`)) {
      const slot = todayAt(now, t.hour ?? 14, t.minute ?? 0, tz);
      if (inSlot(slot)) out.push({ kind: 'tease', sport, slateDate: today, at: later(slot) });
    }
  }
  const hour = zonedParts(now, tz).h;
  if (hour >= NIGHT_FROM_HOUR || hour < NIGHT_UNTIL_HOUR) {
    const slate = nightSlate(now, tz);
    for (const sport of SPORT_KEYS) {
      if (f.night?.[sport]?.enabled && !made.has(`night|${sport}|${slate}`)) out.push({ kind: 'night', sport, slateDate: slate, at: now });
    }
  }
  const e = f.explainer;
  if (e?.enabled && !made.has(`explainer||${today}`)) {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const slot = todayAt(now, e.hour ?? 11, e.minute ?? 0, tz);
    if (weekday === (e.weekday ?? 3) && inSlot(slot)) out.push({ kind: 'explainer', sport: null, slateDate: today, at: later(slot) });
  }
  // Beat the Close: once a week, the 7 slates ending yesterday.
  const b = f.beat_close;
  const yesterday = localDate(now, tz, -1);
  if (b?.enabled && !made.has(`beat_close||${yesterday}`)) {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const slot = todayAt(now, b.hour ?? 10, b.minute ?? 0, tz);
    if (weekday === (b.weekday ?? 2) && inSlot(slot)) out.push({ kind: 'beat_close', sport: null, slateDate: yesterday, at: later(slot) });
  }
  // The Top 5: every day, today's board.
  const bd = f.board;
  // A game preview made for today took the hero slot, so there is no board as well.
  if (bd?.enabled && !made.has(`board||${today}`) && !made.has(`preview|nfl|${today}`)) {
    const slot = todayAt(now, bd.hour ?? 10, bd.minute ?? 0, tz);
    if (inSlot(slot)) out.push({ kind: 'board', sport: null, slateDate: today, at: later(slot), preview: Boolean(f.preview?.enabled) });
  }
  return out;
}

export async function runSocialJob({ db, now = new Date(), deadline, log = () => {} }) {
  const report = { xToken: 'none', published: null, failed: null, x: null, lined: [], skipped: [], errors: [] };
  const settings = await readSettings(db);
  const timeLeft = () => deadline - Date.now();
  report.xToken = await keepXAlive(db, settings, now);

  // 1. One due post per tick.
  if (timeLeft() > PUBLISH_MS) {
    const { data } = await db.rpc('claim_due_social_post', { p_now: now.toISOString() });
    const due = data?.[0];
    if (due) {
      const late = now.getTime() - new Date(due.scheduled_for ?? now).getTime();
      if (late > MAX_LATE_MS) {
        await db.from('social_posts').update({ lifecycle_status: 'failed', error_message: 'Its time passed more than six hours ago, so it was not sent. Schedule it again or post it now.', updated_at: now.toISOString() }).eq('id', due.id);
        report.failed = due.title;
      } else {
        // Instagram (unless unticked), then X when on; X goes out even when Instagram did not take it.
        const done = await sendClaimedPost(db, due);
        if (done.lifecycle_status === 'posted') report.published = due.title;
        else report.failed = due.title;
        report.x = done.x_status ?? null;
      }
    }
  }

  // 2. The daily recaps.
  const tz = settings.time_zone || 'America/Los_Angeles';
  const slate = localDate(now, tz, -1);
  const { data: rows } = await db.from('social_posts').select('sport, slate_date').eq('kind', 'called_it').eq('origin', 'daily').eq('slate_date', slate);
  const made = new Set((rows ?? []).map((r) => `${r.sport}|${r.slate_date}`));
  // In slot order, so each recap's grid ground follows the one scheduled before it.
  for (const need of lineupNeeds({ now, settings, made }).sort((x, y) => x.slot - y.slot)) {
    if (timeLeft() < BUILD_MS) break;
    try {
      const r = await createCalledItPost(db, {
        sport: need.sport, slateDate: need.slateDate, origin: 'daily',
        days: need.days,
        style: { theme: settings.daily?.[need.sport]?.theme, mascot: settings.daily?.[need.sport]?.mascot, ink: settings.daily?.[need.sport]?.ink },
        status: need.schedule ? 'scheduled' : 'draft', scheduledFor: need.schedule ? need.slot : null,
        xEnabled: Boolean(settings.x_daily_enabled && settings.x_refresh_sealed), log,
      });
      if (r.post) report.lined.push(`${need.sport}:${r.post.lifecycle_status}`);
      else report.skipped.push(`${need.sport}:${r.skip}`);
    } catch (e) {
      const message = String(e?.message || e).slice(0, 400);
      report.errors.push(`${need.sport}: ${message}`);
      // Recorded once, so a broken draw shows in the dashboard instead of retrying every 10 minutes.
      await db.from('social_posts').insert([{
        platform: 'instagram', content_type: 'carousel', title: `Called It · ${need.sport.toUpperCase()} · ${need.slateDate}`,
        content_studio_section: 'called-it', template_type: 'called-it', generated_by: 'social_engine', triggered_by: 'cron_daily',
        kind: 'called_it', sport: need.sport, slate_date: need.slateDate, origin: 'daily', lifecycle_status: 'failed',
        error_message: `The recap could not be drawn: ${message}`,
      }]);
    }
  }
  // 3. The other formats, only for automations the owner has turned on.
  const anyOn = SPORT_KEYS.some((k) => settings.formats?.tease?.[k]?.enabled || settings.formats?.night?.[k]?.enabled) || settings.formats?.explainer?.enabled || settings.formats?.beat_close?.enabled || settings.formats?.board?.enabled;
  if (anyOn) {
    const today = localDate(now, tz, 0);
    const { data: frows } = await db.from('social_posts').select('kind, sport, slate_date').in('kind', ['tease', 'night', 'explainer', 'beat_close', 'board', 'preview']).eq('origin', 'daily').in('slate_date', [...new Set([today, nightSlate(now, tz), localDate(now, tz, -1)])]);
    const fmade = new Set((frows ?? []).map((r) => `${r.kind}|${r.sport ?? ''}|${r.slate_date}`));
    const xEnabled = Boolean(settings.x_daily_enabled && settings.x_refresh_sealed);
    for (const need of formatNeeds({ now, settings, made: fmade })) {
      if (timeLeft() < BUILD_MS) break;
      const common = { sport: need.sport, slateDate: need.slateDate, origin: 'daily', style: { theme: 'rotate', mascot: '3d' }, status: 'scheduled', scheduledFor: need.at, xEnabled, log, now };
      try {
        const r = need.kind === 'tease' ? await createTeasePost(db, common)
          : need.kind === 'night' ? await createNightPost(db, common)
            : need.kind === 'beat_close' ? await createBeatClosePost(db, common)
              : need.kind === 'board' ? await heroPost(db, need, common)
              : await createExplainerPost(db, { ...common, topic: await upcomingExplainer(db) });
        if (r.post) report.lined.push(`${need.kind}:${need.sport ?? 'all'}:${r.post.lifecycle_status}`);
        // "games_not_final" is the normal answer all evening; it is not worth a line every 10 minutes.
        else if (r.skip !== 'games_not_final') report.skipped.push(`${need.kind}:${need.sport ?? 'all'}:${r.skip}`);
      } catch (e) {
        const message = String(e?.message || e).slice(0, 400);
        report.errors.push(`${need.kind} ${need.sport ?? ''}: ${message}`);
        await db.from('social_posts').insert([{
          platform: 'instagram', content_type: 'carousel', title: `${need.kind} · ${(need.sport ?? 'all').toUpperCase()} · ${need.slateDate}`,
          content_studio_section: 'called-it', template_type: 'called-it', generated_by: 'social_engine', triggered_by: 'cron_daily',
          kind: need.kind, sport: need.sport, slate_date: need.slateDate, origin: 'daily', lifecycle_status: 'failed',
          error_message: `The post could not be drawn: ${message}`,
        }]);
      }
    }
  }
  log('social_job', report);
  return report;
}
