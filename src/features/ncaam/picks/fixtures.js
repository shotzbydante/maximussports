/** Small builders for NCAAM engine tests. */

export const team = (slug, name, extra = {}) => ({ slug, name, fullName: name, abbrev: name.slice(0, 4).toUpperCase(), logo: null, record: null, rank: null, hasPage: true, ...extra });

/** A book quoting all three markets. */
export function book(key, { spread = -6.5, sp = [-110, -110], total = 145.5, tp = [-110, -110], ml = [-260, 210], at = '2026-11-30T20:00:00Z' } = {}) {
  return {
    key, title: key.toUpperCase(), lastUpdate: at,
    spread: spread == null ? undefined : { homeLine: spread, homePrice: sp[0], awayPrice: sp[1], lastUpdate: at },
    total: total == null ? undefined : { line: total, overPrice: tp[0], underPrice: tp[1], lastUpdate: at },
    h2h: ml == null ? undefined : { home: ml[0], away: ml[1], lastUpdate: at },
  };
}

export function game(id, home, away, books, extra = {}) {
  return {
    gameId: String(id), sport: 'ncaam', status: 'upcoming', startTime: '2026-12-01T00:00:00Z',
    teams: { home, away }, venue: { name: 'Arena', neutralSite: false }, broadcast: { network: 'ESPN' },
    market: { books }, featured: true, ...extra,
  };
}

/** A round robin where every team's true strength is known, for the ratings tests. */
export function roundRobin(strengths, { average = 72, homeCourt = 3 } = {}) {
  const keys = Object.keys(strengths);
  const out = [];
  for (const h of keys) {
    for (const a of keys) {
      if (h === a) continue;
      const [ho, hd] = strengths[h];
      const [ao, ad] = strengths[a];
      out.push({ home: h, away: a, homeScore: average + ho + ad + homeCourt / 2, awayScore: average + ao + hd - homeCourt / 2 });
    }
  }
  return out;
}
