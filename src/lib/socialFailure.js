/**
 * Why a social post did not go out, in plain words.
 *
 * The dashboards used to show every failure the same way, so a day with no
 * MLB games looked like a broken Instagram connection. This sorts a failed
 * attempt into one of four causes:
 *   connection  the account login or token (fix: reconnect / new token)
 *   content     we had nothing to post or could not build it (Instagram was never called)
 *   platform    Instagram or X refused or timed out on this post
 *   unknown
 */

const CONNECTION = /access token|oauth|session has (expired|been invalidated)|invalid token|token (is )?(expired|invalid)|code 190\b|not authori[sz]ed|permission|INSTAGRAM_(ACCOUNT_ID|ACCESS_TOKEN)|X_CLIENT|SOCIAL_SEAL_KEY|connect x again|refresh token|unauthori[sz]ed|\b401\b/i;
const CONTENT_STAGES = new Set(['env_content', 'data_assembly', 'content_build', 'payload_build', 'caption_build', 'slide_render', 'render', 'upload', 'validate', 'preflight', 'build', 'grade']);
const PLATFORM_STAGES = new Set(['create_media', 'poll_container', 'publish_media', 'publish', 'container', 'carousel', 'status', 'children', 'permalink']);

export const CAUSE_LABEL = {
  connection: 'Connection problem',
  content: 'Nothing to post / build problem',
  platform: 'Rejected by the platform',
  unknown: 'Did not post',
};

export const CAUSE_HINT = {
  connection: 'The account login needs fixing before anything can post.',
  content: 'Instagram was never contacted, so this says nothing about the connection.',
  platform: 'The connection worked, but the platform turned this post down or timed out.',
  unknown: '',
};

/**
 * @param {{ response_stage?: string|null, error_message?: string|null, x_error?: string|null }} attempt
 * @param {'instagram'|'x'} [destination]
 * @returns {{ cause: 'connection'|'content'|'platform'|'unknown', label: string, hint: string, summary: string }}
 */
export function failureCause(attempt, destination = 'instagram') {
  const stage = String(attempt?.response_stage ?? '').toLowerCase();
  const message = String((destination === 'x' ? attempt?.x_error : attempt?.error_message) ?? '');
  let cause = 'unknown';
  if (stage === 'env' || CONNECTION.test(message)) cause = 'connection';
  else if (CONTENT_STAGES.has(stage) || /zero picks|no picks|no_upcoming_games|no market|not graded|CAPTION_VALIDATION|slides?|render/i.test(message)) cause = 'content';
  else if (PLATFORM_STAGES.has(stage) || destination === 'x' || /instagram|media|container|carousel|rate limit|try again/i.test(message)) cause = 'platform';
  return { cause, label: CAUSE_LABEL[cause], hint: CAUSE_HINT[cause], summary: plainSummary(message) };
}

/** Short, human version of the stored error, for the common cases. */
export function plainSummary(message) {
  const m = String(message ?? '');
  if (/Zero picks resolved/i.test(m)) return 'No picks for that day (no games on the slate), so there was nothing to post.';
  if (/no_upcoming_games/i.test(m)) return 'No games that day, so nothing was posted.';
  if (/Zero leader categories/i.test(m)) return 'League leader data was empty, so the post could not be built.';
  if (/expired/i.test(m) && /token|session/i.test(m)) return 'The access token has expired.';
  return m.replace(/^\[[A-Z_]+\]\s*/, '').slice(0, 220);
}

/** Counts failed attempts by cause. */
export function countCauses(attempts = [], destination = 'instagram') {
  const out = { connection: 0, content: 0, platform: 0, unknown: 0 };
  for (const a of attempts) out[failureCause(a, destination).cause] += 1;
  return out;
}
