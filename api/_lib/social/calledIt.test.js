import { describe, expect, it } from 'vitest';
import { MIN_WINS, buildCaption, buildDeck, buildXText, dedupe, margin, pickLabel, summarize, textProblems } from './calledIt.js';
import { pickXSlides, slidesFor } from './calledItSlides.js';
import { SPORTS } from './calledIt.js';
import { xLength, X_TEXT_TARGET } from './x.js';

let n = 0;
function pick(o) {
  n += 1;
  return {
    id: `p${n}`, game_id: o.game ?? `g${n}`, tier: o.tier ?? 'tier2', market_type: o.market ?? 'total', selection_side: o.side ?? 'under',
    line_value: o.line ?? 220, price_american: o.price ?? -110, away_team_slug: o.away ?? 'mem', home_team_slug: o.home ?? 'por',
    status: o.status ?? 'won', awayScore: o.as ?? 100, homeScore: o.hs ?? 100, units: o.units ?? (o.status === 'lost' ? -1 : o.status === 'push' ? 0 : 0.91),
    locked_at: o.locked ?? '2026-12-08T00:00:00Z', created_at: '2026-12-08T00:00:00Z',
  };
}

const teams = new Map([['g-spot', { away: { name: 'Grizzlies', full: 'Memphis Grizzlies', abbr: 'MEM', color: '#5d76a9', logo: null }, home: { name: 'Trail Blazers', full: 'Portland Trail Blazers', abbr: 'POR', color: '#e03a3e', logo: null } }]]);

describe('dedupe', () => {
  it('keeps one pick per game and market, highest tier first', () => {
    const a = pick({ game: 'x', tier: 'tier2' });
    const b = pick({ game: 'x', tier: 'tier1' });
    const c = pick({ game: 'x', market: 'runline', side: 'home', line: -3 });
    expect(dedupe([a, b, c]).map((p) => p.id).sort()).toEqual([b.id, c.id].sort());
  });

  it('prefers a graded pick over a newer ungraded re-run', () => {
    const graded = pick({ game: 'y', tier: 'tier2', status: 'won' });
    const rerun = pick({ game: 'y', tier: 'tier1', status: 'pending', locked: '2026-12-09T00:00:00Z' });
    expect(dedupe([graded, rerun]).map((p) => p.id)).toEqual([graded.id]);
  });
});

describe('summarize and buildDeck', () => {
  it('celebrates only winning markets and leaves losing ones out', () => {
    const picks = [
      pick({ market: 'total', status: 'won' }), pick({ market: 'total', status: 'won' }), pick({ market: 'total', status: 'won' }), pick({ market: 'total', status: 'lost' }),
      pick({ market: 'runline', side: 'home', line: -3, status: 'lost' }), pick({ market: 'runline', side: 'home', line: -3, status: 'lost' }), pick({ market: 'runline', side: 'home', line: -3, status: 'won' }),
    ];
    const s = summarize(picks);
    expect(s.markets).toEqual(['total']);
    const deck = buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams: new Map() });
    expect(deck.skip).toBeUndefined();
    expect(deck.hero.record).toBe('3-1');
    expect(deck.rows.every((r) => r.market === 'total')).toBe(true);
    expect(deck.misses).toBe(1);
    expect(deck.stats.map((x) => x.id)).not.toContain('runline');
  });

  it('skips a day with no winning market', () => {
    const picks = [pick({ status: 'won' }), pick({ status: 'lost' }), pick({ status: 'lost' })];
    expect(buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams: new Map() }).skip).toBe('no_winning_market');
  });

  it(`needs at least ${MIN_WINS} wins in a market`, () => {
    const picks = [pick({ status: 'won' }), pick({ status: 'won' })];
    expect(buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams: new Map() }).skip).toBe('no_winning_market');
  });

  it('waits while most picks are ungraded', () => {
    const picks = [pick({ status: 'won' }), pick({ status: 'pending' }), pick({ status: 'pending' })];
    expect(buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams: new Map() }).skip).toBe('not_graded_yet');
  });

  it('adds Top Play only when every Top Play market is itself winning', () => {
    const totals = [1, 2, 3].map(() => pick({ tier: 'tier1', status: 'won' }));
    const losingSpreadTop = [pick({ tier: 'tier1', market: 'runline', side: 'home', line: -2, status: 'lost' }), pick({ market: 'runline', side: 'home', line: -2, status: 'lost' })];
    const deck = buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks: [...totals, ...losingSpreadTop], teams: new Map() });
    expect(deck.stats.map((s) => s.id)).not.toContain('top');
    const clean = buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks: totals, teams: new Map() });
    expect(clean.stats.map((s) => s.id)).toContain('top');
  });
});

describe('labels and margins', () => {
  it('reads totals, spreads and moneylines', () => {
    expect(pickLabel(pick({ market: 'total', side: 'over', line: 218.5 }), teams)).toBe('Over 218.5');
    expect(pickLabel(pick({ game: 'g-spot', market: 'runline', side: 'away', line: 4.5 }), teams)).toBe('Grizzlies +4.5');
    expect(pickLabel(pick({ game: 'g-spot', market: 'moneyline', side: 'home', price: 136 }), teams)).toBe('Trail Blazers ML +136');
    expect(margin(pick({ market: 'total', side: 'under', line: 224, as: 102, hs: 88 }))).toBe(34);
    expect(margin(pick({ market: 'runline', side: 'away', line: 4.5, as: 100, hs: 102 }))).toBe(2.5);
  });
});

describe('text', () => {
  const picks = [
    pick({ game: 'g-spot', market: 'total', side: 'under', line: 224, as: 102, hs: 88, tier: 'tier1' }),
    pick({ market: 'total', side: 'over', line: 210, as: 110, hs: 112 }),
    pick({ market: 'total', side: 'under', line: 230, as: 100, hs: 101 }),
    pick({ market: 'total', side: 'under', line: 225, as: 120, hs: 115, status: 'lost' }),
  ];
  const deck = buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams });

  it('writes a caption with the responsible line and no hype', () => {
    const c = buildCaption(deck);
    // Content plan (Dec 14 2026): the record is the first line, the misses are named, five tags at most, one question.
    expect(c.split('\n')[0]).toMatch(/^\S+ \d+-\d+ on (recommended NBA|NBA)/);
    expect(c).toMatch(/slide 2/);
    expect(c.trim().split('\n').at(-1).split(' ').filter((t) => t.startsWith('#')).length).toBeLessThanOrEqual(5);
    expect((c.match(/\? 👇/g) || []).length).toBe(1);
    expect(c).toMatch(/21\+/);
    expect(c).toMatch(/Grizzlies at Trail Blazers, Under 224: final 102-88/);
    expect(c.length).toBeLessThan(2200);
    expect(textProblems(c, buildXText(deck))).toEqual([]);
  });

  it('keeps the X text under 250 with a tagged link', () => {
    for (const sport of Object.keys(SPORTS)) {
      const t = buildXText({ ...deck, sport, sportLabel: SPORTS[sport].label, link: `https://maximussports.ai${SPORTS[sport].path}` });
      expect(xLength(t)).toBeLessThanOrEqual(X_TEXT_TARGET);
      expect(t).toMatch(/utm_source=x/);
    }
  });

  it('draws cover, results, spotlights and a closing slide; X gets four', () => {
    const a = { font500: '', font700: '', font800: '', logo: '', mascot: null, logos: {} };
    const slides = slidesFor(deck, a, SPORTS.nba);
    const names = slides.map((s) => s.name);
    expect(names[0]).toBe('cover');
    expect(names[1]).toBe('misses');
    expect(names).toContain('list1');
    expect(names).toContain('spotlight1');
    expect(names.at(-1)).toBe('cta');
    expect(pickXSlides(names)).toEqual(['cover', 'misses', 'list1', 'spotlight1', 'spotlight2'].filter((x) => names.includes(x)).slice(0, 4));
    expect(slides.every((s) => !/<script/i.test(s.html))).toBe(true);
  });

  it('escapes team names', () => {
    const evil = new Map([['g-spot', { away: { name: '<img src=x>', abbr: 'X', color: '#000', logo: null }, home: { name: 'B', abbr: 'B', color: '#000', logo: null } }]]);
    const d = buildDeck({ sport: 'nba', slateDate: '2026-12-07', picks, teams: evil });
    const html = slidesFor(d, { logos: {} }, SPORTS.nba).map((s) => s.html).join('');
    expect(html).not.toContain('<img src=x>');
  });
});

describe('7-day recaps and looks', () => {
  const week = () => [pick({ status: 'won' }), pick({ status: 'won' }), pick({ status: 'won' }), pick({ status: 'lost' }), pick({ status: 'won', side: 'over' })];

  it('labels the window and tags the link', () => {
    const deck = buildDeck({ sport: 'nba', slateDate: '2026-12-08', picks: week(), teams: new Map(), days: 7, style: { theme: 'heat', mascot: '2d' } });
    expect(deck.days).toBe(7);
    expect(deck.day).toBe('Dec 2–8');
    expect(deck.fromDate).toBe('2026-12-02');
    expect(buildCaption(deck).split('\n')[0]).toMatch(/NBA .*Dec 2–8\.$/);
    const xt = buildXText(deck);
    expect(xt).toMatch(/last 7 days/);
    expect(xt).toMatch(/called_it_nba_20261208_7d/);
    expect(xLength(xt)).toBeLessThanOrEqual(X_TEXT_TARGET);
  });

  it('a week tolerates a few ungraded picks from last night', () => {
    const picks = [...week(), pick({ status: 'pending' })];
    expect(buildDeck({ sport: 'nba', slateDate: '2026-12-08', picks, teams: new Map(), days: 7 }).skip).toBeUndefined();
  });

  it('draws pale themes with navy text and the navy wordmark, and can drop the mascot', () => {
    const deck = buildDeck({ sport: 'nba', slateDate: '2026-12-08', picks: week(), teams: new Map(), days: 1, style: { theme: 'ice', mascot: 'none' } });
    const assets = { font500: '', font700: '', font800: '', logo: 'data:white', logoNavy: 'data:navy', mascot: 'data:mascot', logos: {} };
    const cover = slidesFor(deck, assets, SPORTS.nba)[0].html;
    expect(cover).toContain('--fg:#0b1b33');
    expect(cover).toContain('data:navy');
    expect(cover).not.toContain('data:mascot');
  });
});

describe('league mark', () => {
  it('college hoops slides carry the NCAA logo when it is loaded', () => {
    const picks = [pick({ status: 'won' }), pick({ status: 'won' }), pick({ status: 'won' }), pick({ status: 'lost' })];
    const deck = buildDeck({ sport: 'ncaam', slateDate: '2026-12-08', picks, teams: new Map() });
    const assets = { font500: '', font700: '', font800: '', logo: 'data:white', mascot: null, league: 'data:ncaa', logos: {} };
    expect(SPORTS.ncaam.leagueLogo).toBe('ncaa-logo.png');
    for (const s of slidesFor(deck, assets, SPORTS.ncaam)) expect(s.html).toContain('data:ncaa');
  });
});

describe('daily variety', () => {
  it('rotates the headline by day and keeps sports apart', async () => {
    const { headlineFor } = await import('./calledIt.js');
    const a = headlineFor('nba', '2026-12-09');
    expect(headlineFor('nba', '2026-12-10')).not.toEqual(a);
    expect(headlineFor('ncaam', '2026-12-09')).not.toEqual(a);
  });

  it('writes a subtitle, highlights teams and lists where they stand', async () => {
    const { buildDeck: bd, highlightedTeams, buildCaption: bc, buildXText: bx, textProblems: tp } = await import('./calledIt.js');
    const tm = new Map([
      ['h1', { away: { id: '1', name: 'Wisconsin', abbr: 'WIS', color: '#c5050c', logo: null }, home: { id: '2', name: 'Marquette', abbr: 'MARQ', color: '#003366', logo: null } }],
      ['h2', { away: { id: '3', name: "Hawai'i", abbr: 'HAW', color: '#024731', logo: null }, home: { id: '4', name: 'Columbia', abbr: 'CLMB', color: '#9bcbeb', logo: null } }],
    ]);
    const picks = [
      pick({ game: 'h1', market: 'runline', side: 'home', line: -5.5, as: 52, hs: 85 }),
      pick({ game: 'h2', market: 'total', side: 'under', line: 146, as: 61, hs: 56 }),
      pick({ market: 'total' }), pick({ market: 'total' }), pick({ market: 'total', status: 'lost' }),
      pick({ market: 'runline', side: 'home', line: -2 , as: 70, hs: 80 }), pick({ market: 'runline', side: 'home', line: -2, as: 70, hs: 80 }),
    ];
    const deck = bd({ sport: 'ncaam', slateDate: '2026-12-07', picks, teams: tm, days: 1 });
    expect(deck.skip).toBeUndefined();
    expect(deck.subtitle).toMatch(/Best call: /);
    const ids = highlightedTeams(deck.rows).map((t) => t.id);
    expect(ids).toContain('2');
    deck.teamSheet = [{ name: 'Marquette', record: '8-1', standing: '1st in Big East', seed: 'AP No. 7', ats: '6-3' }];
    const c = bc(deck);
    expect(c).toMatch(/📋 Where they stand:\nMarquette: 8-1 · 1st in Big East · AP No. 7 · 6-3 ATS/);
    expect(tp(c, bx(deck))).toEqual([]);
    const three = bd({ sport: 'ncaam', slateDate: '2026-12-07', picks, teams: tm, days: 3 });
    expect(bx(three)).toMatch(/last 3 days/);
    expect(bx(three)).toMatch(/_3d/);
  });
});

describe('pick em lines', () => {
  it('writes a 0 spread as PK', () => {
    expect(pickLabel(pick({ game: 'g-spot', market: 'runline', side: 'away', line: 0 }), teams)).toBe('Grizzlies PK');
  });
});
