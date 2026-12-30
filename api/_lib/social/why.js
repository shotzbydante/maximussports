/**
 * The engine's own reasons for a pick, cut down to what fits a slide or a
 * caption. The engines write full sentences for the site (the read, what
 * supports it, how that kind of spot has done against the closing line, the
 * price, the injury note). A post has room for two or three, so this keeps
 * the read and the tested record and drops what belongs on the site.
 */

const text = (v) => String(v ?? '').trim();

/** Sentences that stay on the site: the price, the injury note, context-only lines. */
const SITE_ONLY = /^Price\b|injur|Context only|^Your book\b/i;
/** The sentence that says how this kind of spot has done: the part of the rationale that was tested. */
const TESTED = /closing (spread|total|line)|graded live|\bSince 20\d\d\b|have gone \d+-\d+|\bwon \d+-\d+|\bcovered \d+-\d+|better than the market/i;
/** Said elsewhere on the slide or the caption, so cut from inside a reason. */
const REPEATS = [
  /\s*Win chance [\d.]+% after shrinking that (record )?toward 50%\./gi,
  /\s*A bet needs [\d.]+% to break even\./gi,
  /\s*About \d+ games a season qualify\./gi,
];

const clean = (s) => REPEATS.reduce((out, re) => out.replace(re, ''), text(s)).trim();

function signalsOf(pick) {
  const raw = pick?.top_signals ?? pick?.pick?.topSignals ?? pick?.rationale?.bullets ?? [];
  const list = Array.isArray(raw) ? raw : (raw?.signals ?? []);
  return list.map(clean).filter((s) => s && !SITE_ONLY.test(s));
}

/**
 * Up to `max` reasons in the engine's own order: the read first, and the
 * tested record always among them when the engine gave one.
 */
export function whyLines(pick, max = 3) {
  const all = signalsOf(pick);
  if (all.length <= max) return all;
  const keep = new Set([0]);
  const tested = all.findIndex((s, i) => i > 0 && TESTED.test(s));
  if (tested > 0 && max > 1) keep.add(tested);
  for (let i = 1; i < all.length && keep.size < max; i += 1) keep.add(i);
  return [...keep].sort((a, b) => a - b).map((i) => all[i]);
}

/** The sentence on how this kind of spot has done, or null. */
export function testedLine(pick) {
  return signalsOf(pick).find((s) => TESTED.test(s)) ?? null;
}

/** What drove the pick, as the stored row or the board's pick names it. */
export function driverOf(pick) {
  const p = pick?.payload ?? pick ?? {};
  return p.outcome?.driver ?? p.signal?.id ?? p.modelSource ?? null;
}

const DRIVER_TAG = {
  agree: 'Signals agree',
  signal_agree_v1: 'Signals agree',
  nba_signal_agree: 'Signals agree',
  wind: 'Wind under',
  nfl_v2_wind: 'Wind under',
  market: 'Better number',
};

/** Two or three words for the kind of pick ("Signals agree", "Wind under", "Better number"), or null. */
export function driverTag(pick) {
  return DRIVER_TAG[driverOf(pick)] ?? null;
}

/**
 * One short line for a caption: the engine's short reason when it wrote one,
 * else the first sentence of its read.
 */
export function whyShort(pick) {
  const p = pick?.payload ?? {};
  const short = text(pick?.whyShort ?? p.whyShort ?? pick?.rationale?.whyShort ?? p.rationale?.whyShort);
  if (short) return short;
  const why = clean(pick?.why ?? p.why ?? pick?.rationale?.why ?? signalsOf(pick)[0] ?? '');
  const first = /^.*?[.!?](?=\s|$)/.exec(why)?.[0] ?? why;
  return first.replace(/\.$/, '') || null;
}

/** American odds as the chance they need to break even; -110 when the price is unknown. */
export function breakEven(price) {
  const n = Number(price);
  if (!Number.isFinite(n) || n === 0) return 110 / 210;
  return n < 0 ? -n / (-n + 100) : 100 / (n + 100);
}
