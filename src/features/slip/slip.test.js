import { describe, it, expect, beforeEach, vi } from 'vitest';

// The repo's tests run in node; a small in-memory window is all this needs.
vi.hoisted(() => {
  const store = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => { m.set(k, String(v)); },
      clear: () => m.clear(),
    };
  };
  globalThis.window = { localStorage: store(), sessionStorage: store(), addEventListener: () => {} };
});

vi.mock('../../analytics/index.js', () => ({ track: vi.fn() }));
vi.mock('../../lib/supabaseClient.js', () => ({ getSupabase: () => null }));

import { track } from '../../analytics/index.js';
import { pickRef, slipSnapshot, slateDateOf } from './pickRef.js';
import { recordPickView, toRow, _reset, _queued, _flush } from './pickViews.js';
import { addToSlip, removeFromSlip, getSlip, inSlip, mergeSlips, isSettled, SLIP_MAX, _resetSlip } from './slipStore.js';

const nba = {
  id: '401910099-total-over', gameId: '401910099', tier: 'tier1',
  market: { type: 'total', line: 223.5, priceAmerican: -110 }, priceSource: 'Consensus (10 books)',
  selection: { side: 'over', team: null, label: 'Over 223.5' },
  matchup: { awayTeam: { slug: 'tor', name: 'Toronto Raptors', shortName: 'TOR' }, homeTeam: { slug: 'okc', name: 'Oklahoma City Thunder', shortName: 'OKC' }, startTime: '2026-12-13T20:30Z' },
  rationale: { sections: [{ key: 'projection', text: 'Our projection is 231.2.' }], bullets: ['Our projection is 231.2.'] },
  outcome: { prob: 0.542 }, conviction: { score: 75 },
};
const nfl = {
  id: '401873110-total-under', gameId: 401873110, tier: 'tier1',
  market: { type: 'total', line: 36, priceAmerican: -110 }, book: { key: 'circasports', title: 'Circa Sports' },
  selection: { side: 'under', label: 'Under 36' }, why: '12 mph wind is forecast.',
  matchup: { awayTeam: { slug: 'falcons', shortName: 'ATL' }, homeTeam: { slug: 'browns', shortName: 'CLE' }, startTime: '2026-12-14T01:20Z' },
  rationale: { bullets: ['Wind.', 'Projection 35.2.'] },
};
const ncaam = {
  id: 'ncaam-401929360-runline-home', gameId: '401929360', tier: 'tier2',
  market: { type: 'runline', line: -22.5, priceAmerican: -120 }, book: { title: 'FanDuel' },
  selection: { side: 'home', team: 'Arkansas', label: 'Arkansas -22.5' },
  matchup: { awayTeam: { slug: 'ncaa-250', abbrev: 'UTA' }, homeTeam: { slug: 'arkansas-razorbacks', abbrev: 'ARK' }, startTime: '2026-12-13T22:00Z' },
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  _reset();
  _resetSlip();
  track.mockClear();
});

describe('pickRef', () => {
  it('describes a pick the same way in every sport', () => {
    for (const [p, sport] of [[nba, 'nba'], [nfl, 'nfl'], [ncaam, 'ncaam']]) {
      const ref = pickRef(p, sport);
      expect(ref).toMatchObject({ sport, pick_key: p.id, game_id: String(p.gameId), market_type: p.market.type, label: p.selection.label, recommended: true });
      expect(ref.away.slug).toBeTruthy();
    }
  });
  it('uses the Eastern date of the game, so a late game stays on its slate', () => {
    expect(pickRef(nfl, 'nfl').slate_date).toBe('2026-12-13');
    expect(slateDateOf(null, '2026-12-01')).toBe('2026-12-01');
  });
  it('reads the book from either shape and marks a lean as not recommended', () => {
    expect(pickRef(nba, 'nba').book).toBe('Consensus (10 books)');
    expect(pickRef(nfl, 'nfl').book).toBe('Circa Sports');
    expect(pickRef(nba, 'nba', { lean: true }).recommended).toBe(false);
    expect(pickRef({ ...nba, tier: 'tracked' }, 'nba').recommended).toBe(false);
  });
  it('returns null for a pick with no id or an unknown sport', () => {
    expect(pickRef({}, 'nba')).toBeNull();
    expect(pickRef(nba, 'cricket')).toBeNull();
  });
  it('keeps the reasoning in the slip snapshot, keyed or plain', () => {
    expect(slipSnapshot(nba, 'nba').reasoning).toEqual([{ key: 'projection', text: 'Our projection is 231.2.' }]);
    expect(slipSnapshot(nfl, 'nfl').reasoning).toEqual([{ text: 'Wind.' }, { text: 'Projection 35.2.' }]);
    expect(slipSnapshot(nfl, 'nfl').why).toBe('12 mph wind is forecast.');
    expect(slipSnapshot(ncaam, 'ncaam').reasoning).toEqual([]);
  });
});

describe('recordPickView', () => {
  it('fires once per pick per session', () => {
    const ref = pickRef(nba, 'nba');
    expect(recordPickView(ref, { surface: 'nba_picks', rank: 1 })).toBe(true);
    expect(recordPickView(ref, { surface: 'nba_home', rank: 1 })).toBe(false);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('pick_viewed', expect.objectContaining({ sport: 'nba', pick_key: nba.id, recommended: true, surface: 'nba_picks' }));
  });
  it('saves a row only for a signed-in person, and again after a guest signs in', () => {
    const ref = pickRef(nfl, 'nfl');
    recordPickView(ref, { surface: 's' });
    expect(_queued()).toHaveLength(0);
    expect(recordPickView(ref, { surface: 's', userId: 'u1' })).toBe(true);
    expect(_queued()).toEqual([toRow(ref, 'u1', 's')]);
    expect(_queued()[0]).toMatchObject({ user_id: 'u1', sport: 'nfl', pick_key: nfl.id, selection_label: 'Under 36' });
  });
  it('keeps different sports apart and survives a failing save', async () => {
    recordPickView(pickRef(nba, 'nba'), { userId: 'u1' });
    recordPickView(pickRef(ncaam, 'ncaam'), { userId: 'u1' });
    expect(_queued().map((r) => r.sport)).toEqual(['nba', 'ncaam']);
    const upsert = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(_flush({ from: () => ({ upsert }) })).resolves.toBeUndefined();
    expect(upsert).toHaveBeenCalledWith(expect.any(Array), { onConflict: 'user_id,sport,pick_key', ignoreDuplicates: true });
    expect(_queued()).toHaveLength(0);
  });
});

describe('slip store', () => {
  it('holds picks from several sports in one slip', () => {
    expect(addToSlip(slipSnapshot(nba, 'nba'), { surface: 'nba_picks' }).ok).toBe(true);
    expect(addToSlip(slipSnapshot(nfl, 'nfl')).ok).toBe(true);
    expect(addToSlip(slipSnapshot(ncaam, 'ncaam')).ok).toBe(true);
    expect(getSlip().map((i) => i.sport)).toEqual(['nba', 'nfl', 'ncaam']);
    expect(track).toHaveBeenLastCalledWith('slip_item_added', expect.objectContaining({ slip_size: 3, slip_sports: 3 }));
    expect(JSON.parse(window.localStorage.getItem('mx_bet_slip_v1'))).toHaveLength(3);
  });
  it('refuses a duplicate, an invalid item and a full slip', () => {
    addToSlip(slipSnapshot(nba, 'nba'));
    expect(addToSlip(slipSnapshot(nba, 'nba'))).toEqual({ ok: false, reason: 'duplicate' });
    expect(addToSlip(null)).toEqual({ ok: false, reason: 'invalid' });
    for (let i = 0; i < SLIP_MAX; i += 1) addToSlip({ sport: 'nba', pick_key: `k${i}` }, { silent: true });
    expect(getSlip()).toHaveLength(SLIP_MAX);
    expect(addToSlip({ sport: 'nfl', pick_key: 'one-more' }).reason).toBe('full');
  });
  it('keeps the same key in two sports as two items, and removes only one', () => {
    addToSlip({ sport: 'nba', pick_key: 'x' });
    addToSlip({ sport: 'nfl', pick_key: 'x' });
    expect(removeFromSlip('nba', 'x')).toBe(true);
    expect(inSlip('nfl', 'x')).toBe(true);
    expect(inSlip('nba', 'x')).toBe(false);
    expect(removeFromSlip('nba', 'x')).toBe(false);
  });
  it('starts empty when storage is corrupt', () => {
    window.localStorage.setItem('mx_bet_slip_v1', '{not json');
    expect(getSlip()).toEqual([]);
    window.localStorage.setItem('mx_bet_slip_v1', JSON.stringify([{ nope: 1 }, { sport: 'nba', pick_key: 'a' }]));
    _resetSlip();
    expect(getSlip()).toEqual([{ sport: 'nba', pick_key: 'a' }]);
  });
  it('merges this device with the account without losing or doubling items', () => {
    const local = [{ sport: 'nba', pick_key: 'a' }, { sport: 'nfl', pick_key: 'b' }];
    const server = [{ sport: 'nfl', pick_key: 'b' }, { sport: 'ncaam', pick_key: 'c' }];
    const { merged, toServer } = mergeSlips(local, server);
    expect(merged.map((i) => i.pick_key)).toEqual(['a', 'b', 'c']);
    expect(toServer).toEqual([{ sport: 'nba', pick_key: 'a' }]);
  });
  it('leaves out picks whose games ended, and closes them on the account', () => {
    const now = Date.parse('2026-12-17T06:00Z');
    const old = { sport: 'nba', pick_key: 'old', start_time: '2026-12-14T00:00Z' };
    const tonight = { sport: 'nfl', pick_key: 'new', start_time: '2026-12-17T01:20Z' };
    const undated = { sport: 'nba', pick_key: 'nodate' };
    expect(isSettled(old, now)).toBe(true);
    expect(isSettled(tonight, now)).toBe(false);
    expect(isSettled(undated, now)).toBe(false);
    const { merged, toServer, settled } = mergeSlips([old, undated], [old, tonight], now);
    expect(merged.map((i) => i.pick_key)).toEqual(['nodate', 'new']);
    expect(toServer.map((i) => i.pick_key)).toEqual(['nodate']);
    expect(settled.map((i) => i.pick_key)).toEqual(['old']);
  });
  it('drops ended games from the saved slip when it loads', () => {
    const live = { sport: 'nfl', pick_key: 'live', start_time: new Date(Date.now() + 3600e3).toISOString() };
    window.localStorage.setItem('mx_bet_slip_v1', JSON.stringify([{ sport: 'nba', pick_key: 'gone', start_time: '2026-01-01T00:00Z' }, live]));
    _resetSlip();
    expect(getSlip()).toEqual([live]);
    expect(JSON.parse(window.localStorage.getItem('mx_bet_slip_v1'))).toEqual([live]);
  });
});
