import { describe, expect, it } from 'vitest';
import { FRESH_AFTER_MS, greeting, staleCount, threadAge } from './askOpen';

const now = Date.parse('2026-12-14T03:40:00Z');
const at = (msAgo) => new Date(now - msAgo).toISOString();
const H = 60 * 60 * 1000;

describe('askOpen', () => {
  it('reads the age of the newest timed message', () => {
    expect(threadAge([], now)).toBe(null);
    expect(threadAge([{ createdAt: at(5 * H) }, { id: 'temp' }], now)).toBe(5 * H);
  });

  it('keeps a recent thread whole', () => {
    expect(staleCount([{ createdAt: at(2 * H) }, { createdAt: at(1 * H) }], now)).toBe(0);
  });

  it('sets aside a thread that has gone quiet', () => {
    const old = [{ createdAt: at(23 * H) }, { createdAt: at(23 * H) }];
    expect(staleCount(old, now)).toBe(2);
    expect(FRESH_AFTER_MS).toBe(6 * H);
  });

  it('never sets aside a question being sent now', () => {
    expect(staleCount([{ createdAt: at(23 * H) }, { createdAt: at(23 * H) }, { id: 'temp-1', role: 'user' }], now)).toBe(2);
  });

  it('greets by first name, or without one', () => {
    expect(greeting('Dante Di Cicco', 19)).toBe('Evening, Dante.');
    expect(greeting('', 9)).toBe('Good morning.');
  });
});
