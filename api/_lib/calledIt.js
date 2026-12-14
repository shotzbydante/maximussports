/**
 * Called-it alerts: "a pick you looked at went on to win".
 *
 * Once a day, after the night's games are graded, this finds each signed-in
 * person's recently viewed recommended picks (pick_views), joins them to the
 * graded results (picks + pick_results) by the same identity every sport
 * uses, (sport, pick_key), and tells the person about the winners: one email
 * and one in-app alert per person per run. The email also says how the rest
 * of what they looked at did, losses included.
 *
 * Rules:
 *   - only picks that were recommended when viewed, graded at the line the
 *     person saw: the saved pick at that line when there is one, otherwise
 *     the final score against the viewed number (lines move between saves)
 *   - a pick is announced to a person once (email_send_log metadata)
 *   - the email respects the account's `called_it` choice; the in-app alert
 *     does not need it
 *   - log first, then send, so a failed send is lost, not repeated
 */
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { sendEmailThrottled } from './sendEmail.js';
import { resolvePreferences } from './emailDefaults.js';
import { unsubscribeUrl, unsubscribeHeaders } from './unsubscribe.js';
import { getSubject, renderHTML, renderText } from '../../src/emails/templates/calledIt.js';

const HOUR = 3_600_000;
export const LOG_TYPE = 'called_it';
export const NOTIFICATION_TYPE = 'called_it';
/** How far back a view still counts, and how fresh a result must be. */
export const VIEW_WINDOW_H = 96;
export const RESULT_WINDOW_H = 36;
export const MAX_PER_RUN = 60;
export const MAX_HITS_SHOWN = 6;

const keyOf = (sport, pickKey) => `${sport}:${pickKey}`;
const realAddress = (email) => typeof email === 'string' && email.includes('@') && !email.split('@')[0].includes('+');

/** The number in a call as a reader saw it: "Over 223.5" -> 223.5, "Arkansas -22.5" -> -22.5, "Tech PK" -> 0, a moneyline -> null. */
export function lineFromLabel(label) {
  const text = String(label ?? '');
  if (/\b(pk|pick ?'?em)\b/i.test(text)) return 0;
  const m = text.match(/[+-]?\d+(?:\.\d+)?(?!.*\d)/);
  return m ? Number(m[0]) : null;
}

/**
 * Grade a spread or total at the number a person saw, from the final score.
 * The board saves a pick only at some of the lines it moves through, so the
 * line someone viewed is often not one that was graded.
 * @returns {'won'|'lost'|'push'|null} null when the call or the score cannot be read
 */
export function gradeAtLine(label, pickKey, score) {
  if (!score || score.away == null || score.home == null) return null;
  const line = lineFromLabel(label);
  if (line == null) return null;
  const away = Number(score.away);
  const home = Number(score.home);
  const key = String(pickKey ?? '');
  const text = String(label ?? '').trim();
  const verdict = (x) => (x > 0 ? 'won' : x < 0 ? 'lost' : 'push');
  const totalSide = /-total-(over|under)$/i.exec(key)?.[1] ?? /^(over|under)\b/i.exec(text)?.[1];
  if (totalSide) {
    const total = away + home;
    return verdict(totalSide.toLowerCase() === 'over' ? total - line : line - total);
  }
  const side = /-(?:spread|runline)-(home|away)$/i.exec(key)?.[1];
  if (side) {
    const margin = side.toLowerCase() === 'home' ? home - away : away - home;
    return verdict(margin + line);
  }
  return null;
}

const sameLine = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.01);

const TEAM_CODE = /^[a-z]{2,4}$/;
function teamFrom(payloadTeam, slug) {
  if (payloadTeam) return { slug: payloadTeam.slug ?? slug ?? null, name: payloadTeam.name ?? payloadTeam.shortName ?? null, short: payloadTeam.shortName ?? payloadTeam.abbrev ?? null };
  if (!slug) return null;
  const bare = String(slug).replace(/^[a-z]+:/, '');
  const name = TEAM_CODE.test(bare) ? bare.toUpperCase() : bare.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return { slug, name, short: name };
}

/**
 * Every graded version of each pick, newest first. A pick can be saved more
 * than once as its line moves, so the plan matches on the line a person saw.
 * Works from the picks columns; the payload, when a sport saves one, only
 * supplies fuller team names.
 * @param {Array} pickRows    picks rows { id, sport, pick_key, line_value, price_american, book, away_team_slug, home_team_slug, payload, created_at }
 * @param {Array} resultRows  pick_results rows { pick_id, status, final_away_score, final_home_score, settled_at }
 * @returns {Map<string, object[]>} `${sport}:${pick_key}` -> [{ status, line, price, book, away, home, score, settledAt }]
 */
export function gradeByKey(pickRows, resultRows) {
  const results = new Map(resultRows.map((r) => [r.pick_id, r]));
  const out = new Map();
  const rows = [...pickRows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const row of rows) {
    const res = results.get(row.id);
    if (!res || !['won', 'lost', 'push'].includes(res.status)) continue;
    const k = keyOf(row.sport, row.pick_key);
    const m = row.payload?.matchup || {};
    const list = out.get(k) || [];
    list.push({
      status: res.status,
      line: row.line_value == null ? null : Number(row.line_value),
      price: row.price_american ?? null,
      book: row.book ?? row.payload?.book?.title ?? null,
      away: teamFrom(m.awayTeam, row.away_team_slug),
      home: teamFrom(m.homeTeam, row.home_team_slug),
      score: res.final_away_score != null && res.final_home_score != null
        ? { away: res.final_away_score, home: res.final_home_score } : null,
      settledAt: res.settled_at,
    });
    out.set(k, list);
  }
  return out;
}

/**
 * Who is told about what.
 * @param {Array} views   pick_views rows
 * @param {Map} graded    from gradeByKey
 * @param {object} ctx    { alerted: Set<`${userId}|${sport}:${pick_key}`>, now, resultWindowH }
 * @returns {Map<string, { hits: object[], tally: { won, lost, push } }>} by user id; only people with a new hit
 */
export function calledItPlan(views, graded, { alerted = new Set(), now = Date.now(), resultWindowH = RESULT_WINDOW_H } = {}) {
  const byUser = new Map();
  for (const v of views) {
    if (!v.recommended || !v.selection_label) continue;
    const k = keyOf(v.sport, v.pick_key);
    // The graded pick must be the call this person actually saw: same line.
    const seen = lineFromLabel(v.selection_label);
    const versions = graded.get(k) || [];
    let g = versions.find((x) => sameLine(x.line, seen));
    if (!g) {
      // No save at this line: grade the viewed number against the final score.
      const base = versions.find((x) => x.score);
      const status = base && gradeAtLine(v.selection_label, v.pick_key, base.score);
      if (!status) continue;
      g = { ...base, status, line: seen, price: null, book: null };
    }
    if (now - Date.parse(g.settledAt) > resultWindowH * HOUR) continue;
    const entry = byUser.get(v.user_id) || { hits: [], tally: { won: 0, lost: 0, push: 0 } };
    entry.tally[g.status] += 1;
    if (g.status === 'won' && !alerted.has(`${v.user_id}|${k}`)) {
      entry.hits.push({ key: k, sport: v.sport, pick_key: v.pick_key, label: v.selection_label, viewedAt: v.first_viewed_at, price: g.price, book: g.book, away: g.away, home: g.home, score: g.score });
    }
    byUser.set(v.user_id, entry);
  }
  for (const [id, entry] of byUser) if (entry.hits.length === 0) byUser.delete(id);
  return byUser;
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

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

/**
 * @param {object} [opts]
 * @param {boolean} [opts.dry]  count who is due; write and send nothing
 * @returns {Promise<{ ok, dry, due, emailed, notified, failed, hits }>}
 */
export async function runCalledIt({ now = new Date(), dry = false, sb: sbArg, send = sendEmailThrottled } = {}) {
  const sb = sbArg || getSupabaseAdmin();
  const t = now.getTime();
  const out = { ok: true, dry, due: 0, hits: 0, emailed: 0, notified: 0, failed: 0 };

  const { data: views, error: vErr } = await sb.from('pick_views')
    .select('user_id, sport, pick_key, selection_label, recommended, first_viewed_at')
    .eq('recommended', true)
    .gte('first_viewed_at', new Date(t - VIEW_WINDOW_H * HOUR).toISOString())
    .limit(20000);
  if (vErr) throw new Error(`pick_views: ${vErr.message}`);
  if (!views?.length) return out;

  const keysBySport = new Map();
  for (const v of views) keysBySport.set(v.sport, (keysBySport.get(v.sport) || new Set()).add(v.pick_key));
  const pickRows = [];
  for (const [sport, keys] of keysBySport) {
    for (const part of chunk([...keys], 200)) {
      const { data, error } = await sb.from('picks').select('id, sport, pick_key, line_value, price_american, book, away_team_slug, home_team_slug, payload, created_at').eq('sport', sport).in('pick_key', part).limit(5000);
      if (error) throw new Error(`picks: ${error.message}`);
      pickRows.push(...(data || []));
    }
  }
  const resultRows = [];
  for (const part of chunk(pickRows.map((p) => p.id), 200)) {
    const { data, error } = await sb.from('pick_results').select('pick_id, status, final_away_score, final_home_score, settled_at').in('pick_id', part).in('status', ['won', 'lost', 'push']);
    if (error) throw new Error(`pick_results: ${error.message}`);
    resultRows.push(...(data || []));
  }
  const graded = gradeByKey(pickRows, resultRows);

  const { data: logRows, error: lErr } = await sb.from('email_send_log').select('user_id, metadata')
    .eq('digest_type', LOG_TYPE).gte('sent_at', new Date(t - 14 * 24 * HOUR).toISOString()).limit(10000);
  if (lErr) throw new Error(`email_send_log: ${lErr.message}`);
  const alerted = new Set();
  for (const r of logRows || []) for (const k of r.metadata?.picks || []) alerted.add(`${r.user_id}|${k}`);

  const plan = calledItPlan(views, graded, { alerted, now: t });
  out.due = plan.size;
  for (const e of plan.values()) out.hits += e.hits.length;
  if (dry || plan.size === 0) return out;

  const users = new Map((await listUsers(sb)).map((u) => [u.id, u]));
  const { data: profileRows, error: pErr } = await sb.from('profiles').select('id, display_name, preferences').in('id', [...plan.keys()]);
  if (pErr) throw new Error(`profiles: ${pErr.message}`);
  const profiles = new Map((profileRows || []).map((p) => [p.id, p]));

  let budget = MAX_PER_RUN;
  for (const [userId, { hits, tally }] of plan) {
    if (budget <= 0) break;
    const user = users.get(userId);
    const profile = profiles.get(userId);
    if (!user || !profile) continue;
    budget -= 1;
    const wantsEmail = realAddress(user.email) && !!user.email_confirmed_at && resolvePreferences(profile.preferences).called_it === true;
    const keys = hits.map((h) => h.key);

    // The log row is what makes "once" true for both the email and the alert.
    const { error: logErr } = await sb.from('email_send_log').insert({
      digest_type: LOG_TYPE, user_id: userId, email: user.email, sent_at: now.toISOString(),
      run_mode: 'scheduled', metadata: { picks: keys, tally, emailed: wantsEmail },
    });
    if (logErr) { out.ok = false; console.error(`[calledIt] log failed: ${logErr.message}`); break; }

    const shown = hits.slice(0, MAX_HITS_SHOWN);
    const { error: nErr } = await sb.from('notifications').insert({
      user_id: userId, type: NOTIFICATION_TYPE,
      data: { hits: shown.map((h) => ({ sport: h.sport, pick_key: h.pick_key, label: h.label, away: h.away?.short || h.away?.name || null, home: h.home?.short || h.home?.name || null })), more: hits.length - shown.length, tally },
    });
    if (nErr) console.error(`[calledIt] notification failed: ${nErr.message}`); else out.notified += 1;

    if (!wantsEmail) continue;
    const unsub = unsubscribeUrl(userId, 'called_it');
    const args = { hits: shown, more: hits.length - shown.length, tally, userId, unsubscribeUrl: unsub };
    try {
      await send({ to: user.email, subject: getSubject(args), html: renderHTML(args), text: renderText(args), headers: unsubscribeHeaders(unsub) });
      out.emailed += 1;
    } catch (err) {
      out.failed += 1;
      console.error(`[calledIt] send failed user=${String(userId).slice(0, 8)}: ${err?.message || err}`);
    }
  }
  return out;
}
