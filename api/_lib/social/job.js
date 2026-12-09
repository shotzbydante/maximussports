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
import { SPORT_KEYS } from './calledIt.js';
import { localDate, todayAt } from './clock.js';
import { createCalledItPost, keepXAlive, readSettings, sendClaimedPost } from './store.js';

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
  return SPORT_KEYS.filter((sport) => !made.has(`${sport}|${slate}`)).map((sport) => {
    const d = settings.daily?.[sport] ?? {};
    const slot = todayAt(now, d.hour ?? 10, d.minute ?? 0, tz);
    // Turned on, but the slot is close or gone: make a draft instead of a surprise late post.
    const schedule = Boolean(d.enabled) && slot.getTime() - now.getTime() > 5 * 60_000;
    return { sport, slateDate: slate, schedule, slot };
  });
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
  for (const need of lineupNeeds({ now, settings, made })) {
    if (timeLeft() < BUILD_MS) break;
    try {
      const r = await createCalledItPost(db, {
        sport: need.sport, slateDate: need.slateDate, origin: 'daily',
        days: settings.daily?.[need.sport]?.days ?? 1,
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
  log('social_job', report);
  return report;
}
