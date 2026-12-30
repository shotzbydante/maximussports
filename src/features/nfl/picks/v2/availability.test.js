import { describe, it, expect } from 'vitest';
import { AVAILABILITY, buildSnapShares, startersOut, availabilityEdge, snapName } from './availability.js';

const rows = [];
for (const week of [10, 11, 12, 13]) {
  rows.push({ team: 'KC', week, player: 'Chris Jones', position: 'DT', offPct: 0, defPct: 0.8 });
  rows.push({ team: 'KC', week, player: 'Backup Guy', position: 'LB', offPct: 0, defPct: 0.2 });
  rows.push({ team: 'KC', week, player: 'Patrick Mahomes', position: 'QB', offPct: 1, defPct: 0 });
}
rows.push({ team: 'KC', week: 3, player: 'Long Gone', position: 'WR', offPct: 0.9, defPct: 0 });

describe('nfl availability', () => {
  const shares = buildSnapShares(rows, { week: 14 });

  it('averages each player’s recent snap share and drops one last seen long ago', () => {
    expect(shares.KC[snapName('Chris Jones')]).toMatchObject({ share: 0.8, position: 'DT' });
    expect(shares.KC[snapName('Long Gone')]).toBeUndefined();
  });

  it('uses only games before the week asked about', () => {
    const early = buildSnapShares(rows, { week: 10 });
    expect(early.KC?.[snapName('Chris Jones')]).toBeUndefined();
  });

  it('counts players listed Out or Doubtful by snap share, never the quarterback', () => {
    const out = startersOut([
      { name: 'Chris Jones', position: 'DT', status: 'out' },
      { name: 'Backup Guy', position: 'LB', status: 'questionable' },
      { name: 'Patrick Mahomes', position: 'QB', status: 'out' },
      { name: 'Nobody Known', position: 'WR', status: 'out' },
    ], shares.KC);
    expect(out.out).toBeCloseTo(0.8, 2);
    expect(out.players.map((p) => p.name)).toEqual(['Chris Jones']);
  });

  it('moves the margin toward the healthier team, capped', () => {
    expect(availabilityEdge({ out: 2 }, { out: 0.5 })).toBeCloseTo(-1.5 * AVAILABILITY.pointsPerStarter, 1);
    expect(availabilityEdge({ out: 0 }, { out: 20 })).toBe(AVAILABILITY.cap);
    expect(availabilityEdge(null, { out: 1 })).toBe(0);
  });
});
