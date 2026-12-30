/**
 * pickRef — one small, sport-neutral description of a pick.
 *
 * Every sport's board gives a pick the same core fields (id, gameId, market,
 * selection, matchup). This reads them once so pick views, the bet slip and
 * later the called-it alerts never branch on sport. `pick_key` is the board's
 * pick id, the same value `public.picks.pick_key` stores.
 */

export const SLIP_SPORTS = ['nfl', 'nba', 'ncaam', 'mlb'];

const RECOMMENDED_TIERS = new Set(['tier1', 'tier2', 'tier3']);

const team = (t) => (t ? {
  slug: t.slug ?? null,
  name: t.name ?? t.shortName ?? null,
  short: t.shortName ?? t.abbrev ?? null,
  logo: t.logo ?? null,
} : null);

/** YYYY-MM-DD in US Eastern, the day the slate belongs to. */
export function slateDateOf(startTime, fallback = null) {
  const d = startTime ? new Date(startTime) : null;
  if (!d || Number.isNaN(d.getTime())) return fallback;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
}

/**
 * @param {object} pick   a board pick, any sport
 * @param {string} sport  'nfl' | 'nba' | 'ncaam' | 'mlb'
 * @param {{ lean?: boolean, slateDate?: string, now?: object }} [opts]  now: the number on offer when a locked pick is saved (liveForSlip)
 * @returns {object|null} null when the pick cannot be identified
 */
export function pickRef(pick, sport, { lean = false, slateDate = null } = {}) {
  const key = pick?.id;
  if (!key || !SLIP_SPORTS.includes(sport)) return null;
  const startTime = pick.matchup?.startTime ?? pick.startTime ?? null;
  return {
    sport,
    pick_key: String(key),
    game_id: pick.gameId != null ? String(pick.gameId) : null,
    slate_date: slateDateOf(startTime, slateDate),
    market_type: pick.market?.type ?? null,
    side: pick.selection?.side ?? null,
    label: pick.selection?.label ?? null,
    line: pick.market?.line ?? null,
    price: pick.market?.priceAmerican ?? null,
    book: pick.book?.title ?? pick.priceSource ?? null,
    tier: pick.tier ?? null,
    recommended: !lean && RECOMMENDED_TIERS.has(pick.tier),
    start_time: startTime,
    away: team(pick.matchup?.awayTeam),
    home: team(pick.matchup?.homeTeam),
  };
}

/** The pick as the person saw it, for a slip that must not change later. */
export function slipSnapshot(pick, sport, opts) {
  const ref = pickRef(pick, sport, opts);
  if (!ref) return null;
  const sections = pick.rationale?.sections;
  const bullets = pick.rationale?.bullets;
  const lock = pick.lock || null;
  return {
    ...ref,
    // A locked pick is saved as the ticket we grade, with the number that was on offer at that moment beside it.
    ...(lock ? { line: lock.line ?? ref.line, price: lock.price ?? ref.price, book: lock.book || ref.book, locked_at: lock.lockedAt ?? null } : {}),
    ...(opts?.now ? { now: opts.now } : {}),
    conviction: pick.conviction?.score ?? null,
    win_chance: pick.outcome?.prob ?? null,
    why: pick.why ?? pick.outcome?.why ?? null,
    reasoning: Array.isArray(sections) && sections.length
      ? sections.map((s) => ({ key: s.key, text: s.text }))
      : (Array.isArray(bullets) ? bullets.filter((b) => typeof b === 'string').map((text) => ({ text })) : []),
  };
}

export const refId = (ref) => `${ref.sport}:${ref.pick_key}`;
