/**
 * The reader's own sportsbook, so a pick can be priced where they bet.
 *
 * Saved on the account (Supabase auth user_metadata.sportsbook), so it
 * follows the reader to every device with no table change. `key` is the
 * odds feed's bookmaker key; `titles` are the names the feed may use for it.
 *
 * Our price feed is The Odds API, US region. A book outside it (Hard Rock
 * Bet is in the "us2" region) is still offered: the page says when this
 * game has no price from it, and shows the best number instead.
 */

export const SPORTSBOOKS = [
  { key: 'draftkings', name: 'DraftKings', titles: ['DraftKings'] },
  { key: 'fanduel', name: 'FanDuel', titles: ['FanDuel'] },
  { key: 'betmgm', name: 'BetMGM', titles: ['BetMGM'] },
  { key: 'williamhill_us', name: 'Caesars', titles: ['Caesars', 'William Hill (US)'] },
  { key: 'espnbet', name: 'ESPN BET', titles: ['ESPN BET', 'theScore Bet'] },
  { key: 'fanatics', name: 'Fanatics', titles: ['Fanatics'] },
  { key: 'betrivers', name: 'BetRivers', titles: ['BetRivers'] },
  { key: 'hardrockbet', name: 'Hard Rock Bet', titles: ['Hard Rock Bet', 'Hard Rock'] },
  { key: 'ballybet', name: 'Bally Bet', titles: ['Bally Bet'] },
  { key: 'bovada', name: 'Bovada', titles: ['Bovada'] },
  { key: 'betonlineag', name: 'BetOnline.ag', titles: ['BetOnline.ag'] },
];

const BY_KEY = new Map(SPORTSBOOKS.map((b) => [b.key, b]));

/** The saved book for a signed-in user, or null. */
export function myBook(user) {
  const key = user?.user_metadata?.sportsbook;
  return key && BY_KEY.has(key) ? BY_KEY.get(key) : null;
}

export function bookByKey(key) {
  return BY_KEY.get(key) || null;
}

/**
 * Save (or clear, with null) the reader's book. Resolves to { ok }.
 * The auth client fires USER_UPDATED, so pages showing prices pick it up.
 */
export async function saveMyBook(supabase, key) {
  if (!supabase) return { ok: false };
  if (key != null && !BY_KEY.has(key)) return { ok: false };
  try {
    const { error } = await supabase.auth.updateUser({ data: { sportsbook: key } });
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}
