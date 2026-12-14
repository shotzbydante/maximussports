import { describe, expect, it } from 'vitest';
import { gridLook } from './store.js';

/** A stand-in for the Supabase client: answers the two "previous post" queries. */
function fakeDb({ posted = [], scheduled = [] }) {
  return {
    from: () => {
      const q = { status: null };
      const chain = {
        select: () => chain,
        eq: (col, v) => { if (col === 'lifecycle_status') q.status = v; return chain; },
        lt: () => chain,
        order: () => chain,
        limit: async () => ({ data: q.status === 'posted' ? posted : scheduled }),
      };
      return chain;
    },
  };
}
const deck = (theme, extra = {}) => ({ style: { theme }, ...extra });

describe('grid look', () => {
  it('takes the opposite ground of the post before it', async () => {
    const db = fakeDb({ posted: [{ deck: deck('paper'), posted_at: '2026-12-13T14:00:00Z' }] });
    expect((await gridLook(db, { theme: 'rotate', mascot: '3d' }, 'nba', '2026-12-13', 0, new Date('2026-12-14T13:00:00Z'))).theme).toBe('midnight');
  });
  it('uses a scheduled post when it comes after the last posted one', async () => {
    const db = fakeDb({
      posted: [{ deck: deck('paper'), posted_at: '2026-12-13T22:30:00Z' }],
      scheduled: [{ deck: deck('midnight'), scheduled_for: '2026-12-14T13:00:00Z' }],
    });
    expect((await gridLook(db, { theme: 'rotate' }, 'ncaam', '2026-12-13', 0, new Date('2026-12-14T14:00:00Z'))).theme).toBe('paper');
  });
  it('treats Heat (MAX HEAT) as dark and skips X-only posts', async () => {
    const db = fakeDb({ posted: [{ deck: deck('paper', { sendInstagram: false }), posted_at: '2026-12-14T10:00:00Z' }, { deck: deck('heat'), posted_at: '2026-12-13T10:00:00Z' }] });
    expect((await gridLook(db, { theme: 'rotate' }, 'nba', '2026-12-13')).theme).toBe('paper');
  });
  it('leaves a chosen colour alone', async () => {
    expect((await gridLook(fakeDb({}), { theme: 'blue' }, 'nba', '2026-12-13')).theme).toBe('blue');
  });
});
