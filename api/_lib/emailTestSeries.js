/**
 * The owner's test series: one copy of each email, sent to the owner's
 * address only, so a change can be checked in a real inbox.
 *
 * Ask for one by adding a row to `email_test_requests` (status 'pending').
 * The account-journey cron picks it up on its next run, at most one request
 * per run. Nothing is written to the send log, so a test never counts as a
 * reader's real email.
 *
 *   - Emails that depend on today's data (The Daily Brief, NFL Picks) come
 *     from the real pipeline in owner-test mode (run-daily?test=owner).
 *   - The rest are rendered here from sample data and marked as samples.
 *
 * The recipient is always ADMIN_EMAIL, whatever the request row says.
 */
import { ADMIN_EMAIL } from './admin.js';
import { sendEmailThrottled } from './sendEmail.js';
import { confirmReminder, followNudge, teamPick } from '../../src/emails/templates/journey.js';
import * as welcome from '../../src/emails/templates/confirmSignup.js';
import * as invite from '../../src/emails/templates/inviteEmail.js';
import * as collegeDigest from '../../src/emails/templates/pinnedTeamsAlerts.js';
import { SITE } from '../../src/emails/kit.js';

export const LIVE_TYPES = ['global_briefing', 'nfl_picks'];

const inHours = (now, h) => new Date(now.getTime() + h * 3600 * 1000).toISOString();

/** The sample emails, as { name, subject, html, text }. Pure, so it can be tested. */
export function buildSamples({ now = new Date(), displayName = '' } = {}) {
  // A sample must never unsubscribe anyone: the link opens Settings instead.
  const unsubscribeUrl = `${SITE}/settings`;
  const pickData = {
    unsubscribeUrl,
    picks: [{ teamSlug: 'chiefs', pick: 'Under 40.5', price: '-105', book: 'DraftKings', matchup: 'ARI at KC', away: 'ARI', home: 'KC', kickoff: inHours(now, 48), why: 'DraftKings paid -105; the fair price was -116.' }],
  };
  const digestData = {
    unsubscribeUrl,
    pinnedTeams: [{ name: 'Duke Blue Devils', slug: 'duke-blue-devils' }, { name: 'Purdue Boilermakers', slug: 'purdue-boilermakers' }, { name: 'Michigan Wolverines', slug: 'michigan-wolverines' }],
    scoresToday: [
      { gameId: 's1', homeTeam: 'Duke Blue Devils', awayTeam: 'Kansas Jayhawks', gameStatus: 'Scheduled', startTime: inHours(now, 5), network: 'ESPN', spread: 'DUKE -4.5', overUnder: 151.5 },
      { gameId: 's2', homeTeam: 'Iowa Hawkeyes', awayTeam: 'Purdue Boilermakers', gameStatus: 'Scheduled', startTime: inHours(now, 4), network: 'BTN' },
    ],
  };
  const inviteData = { inviterName: displayName || 'A friend', inviteLink: `${SITE}/join` };
  const one = (name, subject, html, text) => ({ name, subject: `[Test, sample] ${subject}`, html, text });
  return [
    one('welcome', welcome.getSubject({ isWelcome: true }), welcome.renderHTML({ isWelcome: true }), welcome.renderText({ isWelcome: true })),
    one('confirm_reminder', confirmReminder.getSubject(), confirmReminder.renderHTML({ confirmUrl: `${SITE}/settings` }), confirmReminder.renderText({ confirmUrl: `${SITE}/settings` })),
    one('follow_nudge', followNudge.getSubject(), followNudge.renderHTML({ displayName, unsubscribeUrl }), followNudge.renderText()),
    one('team_pick', teamPick.getSubject(pickData), teamPick.renderHTML(pickData), teamPick.renderText(pickData)),
    one('invite', invite.getSubject(inviteData), invite.renderHTML(inviteData), invite.renderText(inviteData)),
    one('ncaam_team_digest', collegeDigest.getSubject(digestData), collegeDigest.renderHTML(digestData), collegeDigest.renderText(digestData)),
  ];
}

async function runLive(type, { baseUrl, secret, fetchImpl }) {
  try {
    const res = await fetchImpl(`${baseUrl}/api/email/run-daily?type=${type}&test=owner`, {
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
      signal: AbortSignal.timeout(85000),
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, sent: body?.sent ?? null, reason: body?.reason || null };
  } catch (err) {
    return { status: 0, error: String(err?.message || err).slice(0, 200) };
  }
}

/**
 * Send one pending test series, if there is one.
 * @returns {Promise<null | { id: string, sent: string[], failed: object[], live: object }>}
 */
export async function runPendingTestSeries({ sb, now = new Date(), send = sendEmailThrottled, baseUrl = SITE, secret = process.env.CRON_SECRET, fetchImpl = fetch } = {}) {
  const { data: rows, error } = await sb.from('email_test_requests').select('id').eq('status', 'pending').order('created_at', { ascending: true }).limit(1);
  if (error || !rows?.length) return null;
  const { id } = rows[0];
  // Claim the request before sending, so a failed run cannot send the series twice.
  const { data: claimed, error: claimErr } = await sb.from('email_test_requests').update({ status: 'sending' }).eq('id', id).eq('status', 'pending').select('id');
  if (claimErr || !claimed?.length) return null;

  const sent = [];
  const failed = [];
  for (const mail of buildSamples({ now })) {
    try {
      await send({ to: ADMIN_EMAIL, subject: mail.subject, html: mail.html, text: mail.text });
      sent.push(mail.name);
    } catch (err) {
      failed.push({ name: mail.name, error: String(err?.message || err).slice(0, 200) });
    }
  }
  const liveResults = await Promise.all(LIVE_TYPES.map((type) => runLive(type, { baseUrl, secret, fetchImpl })));
  const live = Object.fromEntries(LIVE_TYPES.map((type, i) => [type, liveResults[i]]));

  const result = { sent, failed, live };
  await sb.from('email_test_requests').update({ status: failed.length ? 'partial' : 'sent', sent_at: now.toISOString(), result }).eq('id', id);
  return { id, ...result };
}
