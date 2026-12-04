import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchScoresSource } from './_sources.js';

afterEach(() => vi.unstubAllGlobals());

const stub = () => {
  const f = vi.fn(async () => ({ ok: true, json: async () => ({ events: [] }) }));
  vi.stubGlobal('fetch', f);
  return f;
};

describe('fetchScoresSource', () => {
  it('asks for every Division I game when allGames is set', async () => {
    const f = stub();
    await fetchScoresSource('2026-01-02', { allGames: true });
    const url = String(f.mock.calls[0][0]);
    expect(url).toContain('groups=50');
    expect(url).toContain('dates=20260102');
  });

  it('keeps the default board otherwise', async () => {
    const f = stub();
    await fetchScoresSource('2026-01-03');
    const url = String(f.mock.calls[0][0]);
    expect(url).not.toContain('groups=');
    expect(url).toContain('dates=20260103');
  });
});
