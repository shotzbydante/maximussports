import { describe, it, expect, beforeEach } from 'vitest';
import { getPendingFollows, rememberPendingFollow, clearPendingFollows } from './pendingFollow';

// The suite runs in node: a Map stands in for the browser's storage.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => store.clear(),
};

describe('pendingFollow', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the last three taps, each team once', () => {
    rememberPendingFollow({ sport: 'nfl', slug: 'chiefs', surface: 'nfl_home' });
    rememberPendingFollow({ sport: 'nba', slug: 'bos' });
    rememberPendingFollow({ sport: 'nfl', slug: 'chiefs' });
    rememberPendingFollow({ sport: 'mlb', slug: 'bos' });
    rememberPendingFollow({ sport: 'nfl', slug: 'bills' });
    expect(getPendingFollows().map((p) => `${p.sport}:${p.slug}`)).toEqual(['nfl:chiefs', 'mlb:bos', 'nfl:bills']);
  });

  it('ignores junk and clears', () => {
    rememberPendingFollow({ sport: 'cricket', slug: 'x' });
    localStorage.setItem('mx_pending_follow', '{not json');
    expect(getPendingFollows()).toEqual([]);
    rememberPendingFollow({ sport: 'nfl', slug: 'jets' });
    clearPendingFollows();
    expect(getPendingFollows()).toEqual([]);
  });

  it('drops taps older than a week', () => {
    localStorage.setItem('mx_pending_follow', JSON.stringify([{ sport: 'nfl', slug: 'jets', ts: Date.now() - 8 * 864e5 }]));
    expect(getPendingFollows()).toEqual([]);
  });
});
