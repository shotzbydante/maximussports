/**
 * My Record weekly: the Sunday recap of each person's own week.
 *
 * Everyone who saved or opened a pick in the last 7 days and has at least
 * one graded result gets one email, if their `my_record_weekly` choice is on
 * (it follows the Daily Brief choice until they set it). Once a week per
 * person (email_send_log). Log first, then send, so a failed send is lost,
 * not repeated.
 */
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { sendEmailThrottled } from './sendEmail.js';
import { resolvePreferences } from './emailDefaults.js';
import { unsubscribeUrl, unsubscribeHeaders } from './unsubscribe.js';
import { loadMyRecord } from './myRecord.js';
import { getSubject, renderHTML, renderText } from '../../src/emails/templates/myRecordWeekly.js';

const DAY = 86_400_000;
export const LOG_TYPE = 'my_record_weekly';
export const WEEK_DAYS = 7;
export const MAX_PER_RUN = 200;

const realAddress = (email) => typeof email === 'string' && email.includes('@') && !email.split('@')[0].includes('+');
const gradedCount = (t = {}) => (t.won || 0) + (t.lost || 0) + (t.push || 0);
export const hasWeek = (record) => !!record && gradedCount(record.slip.tally) + gradedCount(record.looked.tally) > 0;

async function activeUserIds(sb, sinceIso) {
  const ids = new Set();
  const [{ data: v, error: vErr }, { data: s, error: sErr }] = await Promise.all([
    sb.from('pick_views').select('user_id').eq('recommended', true).gte('first_viewed_at', sinceIso).limit(20000),
    sb.from('slip_items').select('user_id').gte('added_at', sinceIso).limit(20000),
  ]);
  if (vErr) throw new Error(`pick_views: ${vErr.message}`);
  if (sErr) throw new Error(`slip_items: ${sErr.message}`);
  for (const r of [...(v || []), ...(s || [])]) if (r.user_id) ids.add(r.user_id);
  return [...ids];
}

export async function runMyRecordWeekly({ now = new Date(), dry = false, sb: sbArg, send = sendEmailThrottled } = {}) {
  const sb = sbArg || getSupabaseAdmin();
  const t = now.getTime();
  const out = { ok: true, dry, people: 0, due: 0, emailed: 0, skipped: 0, failed: 0 };
  const ids = await activeUserIds(sb, new Date(t - WEEK_DAYS * DAY).toISOString());
  out.people = ids.length;
  if (!ids.length) return out;

  const { data: logRows, error: lErr } = await sb.from('email_send_log').select('user_id')
    .eq('digest_type', LOG_TYPE).gte('sent_at', new Date(t - 6 * DAY).toISOString()).limit(10000);
  if (lErr) throw new Error(`email_send_log: ${lErr.message}`);
  const sent = new Set((logRows || []).map((r) => r.user_id));

  const { data: profileRows, error: pErr } = await sb.from('profiles').select('id, preferences').in('id', ids);
  if (pErr) throw new Error(`profiles: ${pErr.message}`);
  const prefs = new Map((profileRows || []).map((p) => [p.id, resolvePreferences(p.preferences)]));

  let budget = MAX_PER_RUN;
  for (const userId of ids) {
    if (budget <= 0) break;
    if (sent.has(userId) || prefs.get(userId)?.my_record_weekly !== true) { out.skipped += 1; continue; }
    const record = await loadMyRecord(sb, userId, { now: t, sinceDays: WEEK_DAYS });
    if (!hasWeek(record)) { out.skipped += 1; continue; }
    out.due += 1;
    if (dry) continue;

    const { data: u, error: uErr } = await sb.auth.admin.getUserById(userId);
    const user = u?.user;
    if (uErr || !user || !realAddress(user.email) || !user.email_confirmed_at) { out.skipped += 1; continue; }
    budget -= 1;

    const { error: logErr } = await sb.from('email_send_log').insert({
      digest_type: LOG_TYPE, user_id: userId, email: user.email, sent_at: now.toISOString(), run_mode: 'scheduled',
      metadata: { slip: record.slip.tally, looked: record.looked.tally, units: record.slip.units },
    });
    if (logErr) { out.ok = false; console.error(`[myRecordWeekly] log failed: ${logErr.message}`); break; }

    const unsub = unsubscribeUrl(userId, 'my_record_weekly');
    try {
      await send({ to: user.email, subject: getSubject(record), html: renderHTML({ record, userId, unsubscribeUrl: unsub }), text: renderText({ record }), headers: unsubscribeHeaders(unsub) });
      out.emailed += 1;
    } catch (err) {
      out.failed += 1;
      console.error(`[myRecordWeekly] send failed user=${String(userId).slice(0, 8)}: ${err?.message || err}`);
    }
  }
  return out;
}
