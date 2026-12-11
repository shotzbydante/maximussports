/**
 * Number grounding: an answer may only contain numbers that came from data.
 *
 * A stat or an odds figure typed by the model is a liability. Cards are
 * safe by construction (the server builds them), so this checks the few
 * words the model writes above them: every number in those words must
 * appear in a tool result from this turn or already be in the conversation.
 *
 * The comparison ignores sign and a trailing percent, so "-110", "110" and
 * "+3.5%" / "3.5" match. That keeps false alarms rare; the point is to
 * catch an invented figure, not to police formatting.
 */

/** Small counts ("3 picks", "2 games") and the helpline digits are always allowed. */
const ALWAYS = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '21', '800', '100']);

export function numbersIn(text) {
  return (String(text ?? '').match(/\d+(?:\.\d+)?/g) || []).map((n) => String(Number(n)));
}

/**
 * @param {string} text    what the model wrote
 * @param {string[]} sources  tool results (as JSON text), earlier messages, the user's message
 * @returns {string[]} numbers in `text` found in none of the sources
 */
export function ungroundedNumbers(text, sources = []) {
  const known = new Set(ALWAYS);
  for (const s of sources) for (const n of numbersIn(s)) known.add(n);
  known.add(String(new Date().getFullYear()));
  return [...new Set(numbersIn(text).filter((n) => !known.has(n)))];
}

/**
 * Records and tallies ("4-5", "13-9-1"): each digit can pass the number
 * check on its own (small counts are always allowed), so a record the model
 * made up by counting rows slips through. A record in the answer must appear
 * as that record in a source, or as a tool's "4 won, 5 lost" tally.
 */
const RECORD = /(?<![\d.+\-/])(\d{1,3})-(\d{1,3})(?:-(\d{1,3}))?(?!\d|\.\d|%)/g;
const TALLY = /(\d+) won, (\d+) lost(?:, (\d+) push)?/g;
// A record card's row, as JSON: {"won":13,"lost":9,"push":0}.
const JSON_RECORD = /"won":\s*(\d+),\s*"lost":\s*(\d+)(?:,\s*"push":\s*(\d+))?/g;

export function recordsIn(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(RECORD)) {
    if (m[1] === '1' && m[2] === '800') continue; // the helpline
    out.push([m[1], m[2], m[3]].filter((x) => x != null).map(Number).join('-'));
  }
  return out;
}

/** Records in `text` that no source states. */
export function ungroundedRecords(text, sources = []) {
  const known = new Set();
  for (const s of sources) {
    for (const r of recordsIn(s)) known.add(r);
    for (const m of [...String(s ?? '').matchAll(TALLY), ...String(s ?? '').matchAll(JSON_RECORD)]) {
      known.add(`${Number(m[1])}-${Number(m[2])}`);
      if (m[3] != null && Number(m[3]) > 0) known.add(`${Number(m[1])}-${Number(m[2])}-${Number(m[3])}`);
    }
  }
  return [...new Set(recordsIn(text).filter((r) => !known.has(r)))];
}
