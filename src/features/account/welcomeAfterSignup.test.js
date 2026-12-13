import { describe, it, expect } from 'vitest';
import { markWelcome, takeWelcome, peekWelcome, clearWelcome, WELCOME_MAX_AGE_MS } from './welcomeAfterSignup';

function mem() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

describe('welcomeAfterSignup', () => {
  it('hands the sport and placement over once', () => {
    const storage = mem();
    markWelcome({ sport: 'nfl', placement: 'under_first_pick' }, { storage, now: 1000 });
    expect(takeWelcome({ storage, now: 2000 })).toEqual({ sport: 'nfl', placement: 'under_first_pick' });
    expect(takeWelcome({ storage, now: 2000 })).toBeNull();
  });
  it('drops a stale note', () => {
    const storage = mem();
    markWelcome({ sport: 'nba' }, { storage, now: 0 });
    expect(takeWelcome({ storage, now: WELCOME_MAX_AGE_MS + 1 })).toBeNull();
  });
  it('survives junk and missing storage', () => {
    const storage = mem();
    storage.setItem('mx_welcome_pro', '{oops');
    expect(takeWelcome({ storage })).toBeNull();
    expect(takeWelcome({ storage: null })).toBeNull();
    expect(() => markWelcome({}, { storage: null })).not.toThrow();
  });
  it('peek leaves the note for the page after the reload', () => {
    const storage = mem();
    markWelcome({ sport: 'nba' }, { storage, now: 1000 });
    expect(peekWelcome({ storage, now: 1500 })).toEqual({ sport: 'nba', placement: null });
    expect(peekWelcome({ storage, now: 2500 })).toEqual({ sport: 'nba', placement: null });
    clearWelcome({ storage });
    expect(peekWelcome({ storage, now: 3000 })).toBeNull();
  });
});
