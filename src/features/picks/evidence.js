/**
 * What a pick ticket draws, for every sport. Pure.
 *
 * Each sport's engine saves a pick in its own shape. These adapters read a
 * pick and return the same thing for all three:
 *
 *   stats   two or three numbers that carry the call
 *   groups  every line of the engine's reasoning, sorted under four heads
 *           (The read, Matchup or Recent games, Track record, Before you
 *           bet), each with an optional chart of the numbers it cites
 *
 * No sentence is dropped or rewritten: a line the adapter cannot place goes
 * under "The read". Charts are drawn only from numbers the pick carries.
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${r1(Math.abs(v))}`;
const pct1 = (p) => `${(p * 100).toFixed(1)}%`;
const pct0 = (p) => `${Math.round(p * 100)}%`;
const odds = (v) => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));

const HEADS = { read: 'The read', form: 'Recent games', matchup: 'Matchup', record: 'Track record', check: 'Before you bet' };
const ORDER = ['read', 'form', 'matchup', 'record', 'check'];

function build(stats, placed, charts = {}) {
  const groups = ORDER
    .map((key) => ({ key, title: HEADS[key], chart: charts[key] || null, lines: placed.filter((l) => l.group === key) }))
    .filter((g) => g.lines.length > 0 || g.chart);
  return { stats: stats.filter(Boolean), groups };
}

const stat = (value, label, sub = null, tone = null) => ({ value, label, sub, tone });

function scaleChart(line, fair, side) {
  if (!isNum(line) || !isNum(fair)) return null;
  return { type: 'scale', line, fair, lineLabel: 'total', fairLabel: 'projection', over: side === 'over', agrees: (fair >= line) === (side === 'over') };
}

function recordChart(record, prob) {
  if (!record || !(record.won + record.lost > 0)) return null;
  return { type: 'record', record: { won: record.won, lost: record.lost }, prob: isNum(prob) ? prob : null };
}

/* ── NBA ────────────────────────────────────────────────────────────── */

const NBA_GROUP = {
  lean: 'read', projection: 'read', ratings: 'read', market: 'read', tracked: 'read',
  recent: 'form', trend: 'form', form_away: 'form', form_home: 'form', margins: 'form',
  record: 'record', eras: 'record',
  rest: 'check', price: 'check', injuries: 'check',
};
const ICONS = { agree: 'check', short: 'alert', luck: 'scale', rest: 'rest', price: 'price', injuries: 'alert', lean: 'scale' };
const TONES = { injuries: 'warn', lean: 'warn' };

export function nbaEvidence(pick) {
  const sections = pick?.rationale?.sections || [];
  if (sections.length === 0) return null;
  const type = pick.market?.type;
  const line = pick.market?.line ?? pick.totalDebug?.marketTotal ?? null;
  const fair = pick.totalDebug?.fairTotal ?? pick.expectedTotal ?? null;
  const record = pick.outcome?.record || null;
  const prob = pick.outcome?.prob ?? pick.modelProb ?? null;
  const recommended = pick.pickRole === 'hero' && !!record;
  const rest = pick.outcome?.driver === 'rest';
  const m = pick.matchup || {};

  const stats = [];
  if (type === 'total' && isNum(fair) && isNum(line)) stats.push(stat(r1(fair), 'Our projection', `${signed(fair - line)} vs the total`, 'up'));
  if (type === 'runline' && isNum(pick.spreadDebug?.ratingsHomeMargin)) {
    const d = pick.spreadDebug.ratingsHomeMargin;
    const fav = d >= 0 ? m.homeTeam : m.awayTeam;
    stats.push(stat(`${fav?.shortName || ''} by ${r1(Math.abs(d))}`.trim(), 'Season margins', 'with home court'));
  }
  if (recommended) {
    const agree = pick.outcome?.driver === 'agree';
    stats.push(stat(`${record.won}-${record.lost}`, agree ? 'When signals agree' : rest ? 'This spot since 2012' : pick.tier === 'tier1' ? 'Top Play totals' : 'Recommended totals', agree ? 'vs the close since 2012' : rest ? 'against the close' : 'this season, graded live'));
    if (isNum(prob)) stats.push(stat(pct1(prob), 'Win chance', 'shrunk toward 50%', 'up'));
  } else if (type === 'moneyline') {
    if (isNum(prob)) stats.push(stat(pct0(prob), 'Chance to win', 'vig removed'));
    if (isNum(pick.market?.priceAmerican)) stats.push(stat(odds(pick.market.priceAmerican), 'Consensus price'));
  } else {
    if (type === 'total' && isNum(line)) stats.push(stat(r1(line), 'Market total'));
    stats.push(stat('≈ 50%', 'Win chance', 'a lean, not a pick', 'quiet'));
  }

  const lines = sections.map((s) => ({
    key: s.key, text: s.text, icon: ICONS[s.key] || null, tone: TONES[s.key] || null,
    group: s.key === 'rest' && rest ? 'read' : (NBA_GROUP[s.key] || 'read'),
  }));

  const isTotal = type === 'total';
  const over = pick.selection?.side === 'over';
  const rows = [[m.awayTeam, pick.awayTeamForm], [m.homeTeam, pick.homeTeamForm]]
    .filter(([, f]) => f?.sample > 0 && isNum(f.recentScoringAvg) && isNum(f.recentAllowedAvg))
    .map(([team, f]) => {
      const last = isTotal ? f.recentTotalAvg : f.recentMarginAvg;
      const agrees = isTotal && isNum(line) && isNum(last) ? (last >= line) === over : null;
      return {
        team, note: `last ${f.sample} ${f.sample === 1 ? 'game' : 'games'}`,
        cells: [
          { v: String(Math.round(f.recentScoringAvg)) },
          { v: String(Math.round(f.recentAllowedAvg)) },
          { v: !isNum(last) ? '–' : isTotal ? String(Math.round(last)) : signed(last), tone: agrees === true ? 'up' : agrees === false ? 'strong' : null },
        ],
      };
    });
  const table = rows.length > 0 ? {
    type: 'table', head: ['Scored', 'Allowed', isTotal ? 'Combined' : 'Margin'], rows,
    foot: isTotal && isNum(line) ? { label: 'Tonight’s total', value: r1(line) } : null,
  } : null;

  return build(stats, lines, {
    read: isTotal ? scaleChart(line, fair, pick.selection?.side) : null,
    form: table,
    record: recommended ? recordChart(record, prob) : null,
  });
}

/* ── Bullets without keys (NFL, college basketball) ─────────────────── */

const RULES = [
  // The call itself: its win chance, or the projection against the market.
  ['read', /win chance|^our projection|^projection\b|with the vig removed/i],
  // The ticket: when it locked and at what price.
  ['check', /^locked\b|ticket that gets graded/i],
  ['matchup', /maximus ratings|unit mismatch|talent|ratings project|ratings make|head coach|coaches/i],
  ['check', /^(conditions|quarterback)\b|\bwind\b|forecast|injur|not recommended|tracked, not|short week|\bbye\b|travel|missing a player|thin market|few books|market consensus/i],
  ['record', /since 20\d\d|coin flip|have covered|have won|in games like this|cover about half/i],
];

function place(text) {
  for (const [group, re] of RULES) if (re.test(text)) return group;
  return 'read';
}

function iconFor(group, text) {
  if (group !== 'check') return null;
  if (/^locked\b|ticket that gets graded|market consensus/i.test(text)) return 'price';
  if (/wind|conditions|forecast/i.test(text)) return 'weather';
  if (/injur|quarterback|missing a player/i.test(text)) return 'alert';
  return 'scale';
}

function linesFrom(texts, lead = null) {
  const seen = new Set();
  const out = [];
  for (const t of texts) {
    const text = typeof t === 'string' ? t.trim() : '';
    if (!text || seen.has(text)) continue;
    seen.add(text);
    // The pick's own sentence always opens the read.
    const group = text === lead ? 'read' : place(text);
    const icon = iconFor(group, text);
    out.push({ key: `l${out.length}`, text, group, icon, tone: icon === 'alert' ? 'warn' : null });
  }
  return out;
}

const heroOf = (pick) => pick?.pickRole === 'hero';

/* ── NFL ────────────────────────────────────────────────────────────── */

export function nflEvidence(pick) {
  const bullets = pick?.rationale?.bullets || [];
  if (bullets.length === 0) return null;
  const type = pick.market?.type;
  const line = pick.market?.line;
  const o = pick.outcome || {};
  const prob = o.prob ?? pick.modelProb ?? null;
  const hero = heroOf(pick);
  const price = pick.lock?.price ?? pick.market?.priceAmerican;
  const book = pick.lock?.book || pick.book?.title;

  const stats = [];
  if (type === 'total' && isNum(pick.expectedTotal) && isNum(line)) {
    stats.push(stat(r1(pick.expectedTotal), 'Our projection', `${signed(pick.expectedTotal - line)} vs the total`, hero ? 'up' : null));
  } else if (type === 'runline' && isNum(o.gap)) {
    stats.push(stat(`${r1(Math.abs(o.gap))} pts`, 'Projection vs line', 'points apart', hero ? 'up' : null));
  } else if (type === 'moneyline' && isNum(price)) {
    stats.push(stat(odds(price), 'Best price', book ? `at ${book}` : null));
  }
  if (o.record && o.record.won + o.record.lost > 0) stats.push(stat(`${o.record.won}-${o.record.lost}`, 'Picks like this', 'since 2011'));
  if (isNum(prob)) {
    stats.push(type === 'moneyline'
      ? stat(pct0(prob), 'Chance to win', 'vig removed')
      : stat(pct1(prob), 'Win chance', hero ? 'shrunk toward 50%' : 'a lean, not a pick', hero ? 'up' : 'quiet'));
  }
  if (stats.length < 3 && isNum(pick.ev) && hero) stats.push(stat(`${signed(pick.ev * 100)}%`, 'Expected value', book ? `at ${book}` : 'at this price'));

  const why = pick.why || pick.rationale?.why;
  const lines = linesFrom([why, ...bullets], typeof why === 'string' ? why.trim() : null);
  return build(stats, lines, {
    read: type === 'total' ? scaleChart(line, pick.expectedTotal, pick.selection?.side) : null,
    record: recordChart(o.record, type === 'moneyline' ? null : prob),
  });
}

/* ── College basketball ─────────────────────────────────────────────── */

/**
 * @param {object} pick
 * @param {object} [detail]  the game's row from the board: market consensus, ratings, both teams
 */
export function ncaamEvidence(pick, detail = null) {
  if (!pick) return null;
  const texts = [...(pick.rationale?.bullets || [])];
  const mk = detail?.market;
  const fmtLine = (v) => (!isNum(v) ? '' : v > 0 ? `+${v}` : `${v}`);
  if (mk?.books) texts.push(`Market consensus across ${mk.books} books: ${detail.homeTeam.name} ${fmtLine(mk.spreadHome)}, total ${mk.total ?? 'not posted'}.`);
  const r = detail?.ratings;
  if (r?.away && r?.home) {
    texts.push(`Maximus ratings: ${detail.awayTeam.name} ${r.away.rating > 0 ? '+' : ''}${r.away.rating} (No. ${r.away.rank} of ${r.teams}), ${detail.homeTeam.name} ${r.home.rating > 0 ? '+' : ''}${r.home.rating} (No. ${r.home.rank}). Points better than an average team, from this season’s scores.`);
  }
  if (texts.length === 0) return null;

  const type = pick.market?.type;
  const hero = heroOf(pick);
  const o = pick.outcome || {};
  const prob = o.prob ?? pick.modelProb ?? null;
  const price = pick.lock?.price ?? pick.market?.priceAmerican;
  const book = pick.lock?.book || pick.book?.title;

  const stats = [];
  if (isNum(prob)) {
    stats.push(type === 'moneyline'
      ? stat(pct0(prob), 'Chance to win', 'vig removed')
      : stat(pct1(prob), 'Win chance', hero ? (pick.lock ? 'at the locked number' : 'at this number') : 'a lean, not a pick', hero ? 'up' : 'quiet'));
  }
  if (isNum(price)) stats.push(stat(odds(price), hero ? 'Graded price' : 'Best price', book ? `at ${book}` : null));
  if (hero && isNum(pick.ev)) stats.push(stat(`${signed(pick.ev * 100)}%`, 'Expected value', pick.lock ? 'when we locked it' : 'at this price', pick.ev > 0 ? 'up' : null));
  else if (o.record && o.record.won + o.record.lost > 0) stats.push(stat(`${o.record.won}-${o.record.lost}`, 'Sides like this', 'ratings, flatness undone'));
  else if (isNum(o.gap) && o.gap !== 0) stats.push(stat(`${r1(Math.abs(o.gap))} pts`, 'Ratings vs line', 'points apart'));

  const table = r?.away && r?.home ? {
    type: 'table', head: ['Rating', 'Rank'],
    rows: [[detail.awayTeam, r.away], [detail.homeTeam, r.home]].map(([team, x]) => ({
      team, note: null,
      cells: [{ v: `${x.rating > 0 ? '+' : ''}${x.rating}`, tone: x.rating > 0 ? 'up' : null }, { v: `No. ${x.rank}` }],
    })),
    foot: isNum(r.teams) ? { label: 'Teams rated', value: String(r.teams) } : null,
  } : null;

  return build(stats, linesFrom(texts), {
    matchup: table,
    record: o.record ? recordChart(o.record, prob) : null,
  });
}
