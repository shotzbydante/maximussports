/**
 * Sign-ups who gave an email but have not confirmed it yet ("leads").
 *
 * The email asks on /max-heat and /nfl/insights say the picks "also reach
 * your inbox Thursday and Sunday". The picks email only went to accounts with
 * a profile row, which is made at confirmation, so the people who never
 * opened the confirm email never got the picks they were promised either.
 *
 * A lead now gets the NFL picks email, with a confirm button on top, for its
 * first LEAD_MAX_SENDS sends inside LEAD_WINDOW_DAYS of signing up. After
 * that it stops until they confirm. Unsubscribing a lead (no profile row to
 * write the choice to) leaves an `<email>_optout` row in email_send_log.
 */

export const LEAD_WINDOW_DAYS = 30;
export const LEAD_MAX_SENDS = 2;
export const LEAD_TYPES = Object.freeze(['nfl_picks']);

const DAY = 86_400_000;

export const optoutType = (prefKey) => `${prefKey}_optout`;

/** Test aliases ("name+tag@") never count as leads. */
const realAddress = (email) => typeof email === 'string' && email.includes('@') && !email.split('@')[0].includes('+');

/**
 * Unconfirmed sign-ups due this email.
 * @param {Array} users              auth users
 * @param {object} ctx
 * @param {object} ctx.profiles      { [userId]: profile } — anyone with a row is not a lead
 * @param {Map<string, number>} ctx.sends  earlier sends of this email per user
 * @param {Set<string>} ctx.optedOut users who unsubscribed while still a lead
 */
export function dueLeads(users, { profiles = {}, sends = new Map(), optedOut = new Set() } = {}, now = Date.now()) {
  return (users || []).filter((u) => {
    if (!u?.id || u.email_confirmed_at || !realAddress(u.email)) return false;
    if (profiles[u.id]) return false;
    const age = now - Date.parse(u.created_at);
    if (!(age >= 0 && age < LEAD_WINDOW_DAYS * DAY)) return false;
    if (optedOut.has(u.id)) return false;
    return (sends.get(u.id) || 0) < LEAD_MAX_SENDS;
  });
}

/** How many times each lead has had this email, and who opted out. */
export async function leadHistory(sb, type, userIds) {
  const sends = new Map();
  const optedOut = new Set();
  if (!userIds.length) return { sends, optedOut };
  const { data, error } = await sb
    .from('email_send_log')
    .select('user_id, digest_type')
    .in('user_id', userIds)
    .in('digest_type', [type, optoutType(type)])
    .limit(10000);
  if (error) throw new Error(`email_send_log read: ${error.message}`);
  for (const r of data || []) {
    if (r.digest_type === type) sends.set(r.user_id, (sends.get(r.user_id) || 0) + 1);
    else optedOut.add(r.user_id);
  }
  return { sends, optedOut };
}
