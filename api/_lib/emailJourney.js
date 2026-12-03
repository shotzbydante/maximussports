/**
 * The account journey: three short emails, each sent at most once.
 *
 *   confirm_reminder  a sign-up that is still unconfirmed a day later
 *   follow_nudge      a confirmed account, two days old, that follows no team
 *   team_pick         a recommended NFL pick on a followed team's game
 *
 * Runs every 30 minutes from /api/cron/email/journey. email_send_log is how
 * "once" is enforced: the row is written before the email is sent, and a run
 * that finds a row skips that person.
 *
 * Who is left out:
 *   - follow_nudge and team_pick respect the account's email choices
 *   - team_pick skips Pro accounts with pick alerts on (they were told the
 *     moment the pick locked) and waits an hour after the lock, which is
 *     what Pro's alert is for
 *   - nothing is sent about a game that has kicked off
 *
 * Each window has an upper edge, so turning this on does not mail the whole
 * back catalogue of old accounts.
 */
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { sendEmailThrottled } from './sendEmail.js';
import { effectivePlanTier } from './entitlements.js';
import { resolvePreferences } from './emailDefaults.js';
import { wantsPickAlerts } from './nflPickAlerts.js';
import { splitFollows } from './emailTeams.js';
import { unsubscribeUrl, unsubscribeHeaders } from './unsubscribe.js';
import { summarizePick } from '../../src/features/nfl/picks/pickSummary.js';
import { confirmReminder, followNudge, teamPick } from '../../src/emails/templates/journey.js';

const HOUR = 3_600_000;
export const WINDOWS = Object.freeze({
  confirm: { afterH: 24, untilH: 72 },
  nudge: { afterH: 36, untilH: 168 },
  pick: { afterMin: 60, untilMin: 360 },
});
/** Most emails one run may send, across all three kinds. */
export const MAX_PER_RUN = 40;

const ageH = (iso, now) => (now - Date.parse(iso)) / HOUR;
const inWindow = (iso, now, { afterH, untilH }) => { const h = ageH(iso, now); return h >= afterH && h < untilH; };
/** Test aliases ("name+tag@") never get journey emails. */
const realAddress = (email) => typeof email === 'string' && email.includes('@') && !email.split('@')[0].includes('+');

/** Unconfirmed sign-ups due their one reminder. */
export function dueConfirmReminders(users, sent, now = Date.now()) {
  return users.filter((u) => realAddress(u.email) && !u.email_confirmed_at && inWindow(u.created_at, now, WINDOWS.confirm) && !sent.has(u.id));
}

/** Confirmed accounts that follow nobody and have not been asked. */
export function dueFollowNudges(users, { followers, sent, profiles }, now = Date.now()) {
  return users.filter((u) => {
    if (!realAddress(u.email) || !u.email_confirmed_at || !inWindow(u.created_at, now, WINDOWS.nudge)) return false;
    if (followers.has(u.id) || sent.has(u.id)) return false;
    const prefs = resolvePreferences(profiles.get(u.id)?.preferences);
    return prefs.global_briefing === true || prefs.nfl_picks === true;
  });
}

/** A stored pick row as the fields the email shows, with both teams' slugs. */
export function pickForEmail(rowOrPayload) {
  const payload = rowOrPayload?.payload || rowOrPayload;
  const m = payload?.matchup || {};
  return {
    id: rowOrPayload?.id ?? payload?.id,
    ...summarizePick(payload),
    away: m.awayTeam?.shortName || m.awayTeam?.abbrev || '',
    home: m.homeTeam?.shortName || m.homeTeam?.abbrev || '',
    slugs: [m.awayTeam?.slug, m.homeTeam?.slug].filter(Boolean),
  };
}

/**
 * Who hears about which picks.
 * @param {Array} picks        from pickForEmail
 * @param {Array} users        auth users
 * @param {object} ctx         { follows: Map<userId, string[] nfl slugs>, profiles: Map, sent: Set<`${userId}:${pickId}`> }
 * @returns {Array<{ user, profile, picks }>}
 */
export function teamPickPlan(picks, users, { follows, profiles, sent }) {
  const plan = [];
  for (const u of users) {
    if (!realAddress(u.email) || !u.email_confirmed_at) continue;
    const mine = follows.get(u.id) || [];
    if (mine.length === 0) continue;
    const profile = profiles.get(u.id) || null;
    if (wantsPickAlerts(profile)) continue;
    if (resolvePreferences(profile?.preferences).nfl_team_picks !== true) continue;
    const hits = [];
    for (const pick of picks) {
      const teamSlug = mine.find((s) => pick.slugs.includes(s));
      if (teamSlug && !sent.has(`${u.id}:${pick.id}`)) hits.push({ ...pick, teamSlug });
    }
    if (hits.length) plan.push({ user: u, profile, picks: hits });
  }
  return plan;
}

async function listUsers(sb) {
  const all = [];
  for (let page = 1; ; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const users = data?.users || [];
    all.push(...users);
    if (users.length < 1000) return all;
  }
}

async function sentLog(sb, type, sinceIso) {
  const { data, error } = await sb.from('email_send_log').select('user_id, metadata').eq('digest_type', type).gte('sent_at', sinceIso).limit(10000);
  if (error) throw new Error(`email_send_log: ${error.message}`);
  return data || [];
}

async function log(sb, type, user, metadata = {}) {
  const { error } = await sb.from('email_send_log').insert({ digest_type: type, user_id: user.id, email: user.email, sent_at: new Date().toISOString(), run_mode: 'journey', metadata });
  if (error) console.error(`[emailJourney] log failed type=${type}: ${error.message}`);
  return !error;
}

/**
 * @param {object} [opts]
 * @param {boolean} [opts.dry]  count who is due; send and log nothing
 * @returns {Promise<{ ok, dry, due: {confirm, nudge, pick}, sent: {confirm, nudge, pick}, failed }>}
 */
export async function runEmailJourney({ now = new Date(), dry = false, sb: sbArg, send = sendEmailThrottled } = {}) {
  const sb = sbArg || getSupabaseAdmin();
  const t = now.getTime();
  const out = { ok: true, dry, due: { confirm: 0, nudge: 0, pick: 0 }, sent: { confirm: 0, nudge: 0, pick: 0 }, failed: 0 };
  let budget = MAX_PER_RUN;

  const users = await listUsers(sb);
  const { data: profileRows, error: pErr } = await sb.from('profiles').select('id, display_name, preferences, plan_tier, subscription_status').limit(5000);
  if (pErr) throw new Error(`profiles: ${pErr.message}`);
  const profiles = new Map((profileRows || []).map((p) => [p.id, p]));
  // Read follows directly and fail loudly: an empty answer here would make
  // every account look like it follows nobody.
  const { data: teamRows, error: tErr } = await sb.from('user_teams').select('user_id, team_slug').limit(20000);
  if (tErr) throw new Error(`user_teams: ${tErr.message}`);
  const storedByUser = new Map();
  for (const r of teamRows || []) storedByUser.set(r.user_id, [...(storedByUser.get(r.user_id) || []), r.team_slug]);
  const follows = new Map();
  const followers = new Set(storedByUser.keys());
  for (const [id, stored] of storedByUser) {
    const nfl = splitFollows(stored).nfl;
    if (nfl.length) follows.set(id, nfl);
  }
  const longAgo = new Date(t - 30 * 24 * HOUR).toISOString();

  const deliver = async (kind, type, user, mail, metadata) => {
    if (budget <= 0) return;
    budget -= 1;
    // Log first, then send: the log row is what makes "once" true. If the
    // log cannot be written nothing goes out, and if the send then fails the
    // email is lost, not repeated.
    if (!(await log(sb, type, user, metadata))) { budget = 0; out.ok = false; return; }
    try {
      await send({ to: user.email, ...mail });
      out.sent[kind] += 1;
    } catch (err) {
      out.failed += 1;
      console.error(`[emailJourney] ${type} failed user=${String(user.id).slice(0, 8)}: ${err?.message || err}`);
    }
  };

  // 1. Confirm reminder: a fresh sign-in link, as the first confirmation email carried.
  const confirmSent = new Set((await sentLog(sb, 'confirm_reminder', longAgo)).map((r) => r.user_id));
  const confirmDue = dueConfirmReminders(users, confirmSent, t);
  out.due.confirm = confirmDue.length;
  if (!dry) {
    const appUrl = process.env.APP_URL || process.env.VITE_APP_URL || 'https://maximussports.ai';
    for (const u of confirmDue) {
      const { data, error } = await sb.auth.admin.generateLink({ type: 'magiclink', email: u.email, options: { redirectTo: `${appUrl}/auth/callback` } });
      const confirmUrl = data?.properties?.action_link;
      if (error || !confirmUrl) { out.failed += 1; continue; }
      await deliver('confirm', 'confirm_reminder', u, { subject: confirmReminder.getSubject(), html: confirmReminder.renderHTML({ confirmUrl }), text: confirmReminder.renderText({ confirmUrl }) });
    }
  }

  // 2. Follow nudge.
  const nudgeSent = new Set((await sentLog(sb, 'follow_nudge', longAgo)).map((r) => r.user_id));
  const nudgeDue = dueFollowNudges(users, { followers, sent: nudgeSent, profiles }, t);
  out.due.nudge = nudgeDue.length;
  if (!dry) {
    for (const u of nudgeDue) {
      const unsub = unsubscribeUrl(u.id, 'global_briefing');
      const args = { displayName: profiles.get(u.id)?.display_name || '', unsubscribeUrl: unsub };
      await deliver('nudge', 'follow_nudge', u, { subject: followNudge.getSubject(), html: followNudge.renderHTML(args), text: followNudge.renderText(args), headers: unsubscribeHeaders(unsub) });
    }
  }

  // 3. A pick on a followed team's game: recommended, locked at least an hour ago, not kicked off.
  const { data: pickRows, error: kErr } = await sb.from('picks')
    .select('id, payload, locked_at, start_time')
    .eq('sport', 'nfl').not('payload', 'is', null).neq('tier', 'tracking')
    .lte('locked_at', new Date(t - WINDOWS.pick.afterMin * 60_000).toISOString())
    .gte('locked_at', new Date(t - WINDOWS.pick.untilMin * 60_000).toISOString())
    .gt('start_time', now.toISOString());
  if (kErr) throw new Error(`picks: ${kErr.message}`);
  const picks = (pickRows || []).map(pickForEmail).filter((x) => x.pick && x.slugs.length);
  if (picks.length) {
    const sentPairs = new Set();
    for (const r of await sentLog(sb, 'team_pick', new Date(t - 7 * 24 * HOUR).toISOString())) {
      for (const id of r.metadata?.picks || []) sentPairs.add(`${r.user_id}:${id}`);
    }
    const plan = teamPickPlan(picks, users, { follows, profiles, sent: sentPairs });
    out.due.pick = plan.length;
    if (!dry) {
      for (const { user, profile, picks: mine } of plan) {
        const unsub = unsubscribeUrl(user.id, 'nfl_team_picks');
        const args = { picks: mine, isPro: effectivePlanTier(profile) === 'pro', unsubscribeUrl: unsub };
        await deliver('pick', 'team_pick', user, { subject: teamPick.getSubject(args), html: teamPick.renderHTML(args), text: teamPick.renderText(args), headers: unsubscribeHeaders(unsub) }, { picks: mine.map((x) => x.id) });
      }
    }
  }

  console.log(`[emailJourney] ${JSON.stringify(out)}`);
  return out;
}
