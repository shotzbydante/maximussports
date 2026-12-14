import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { proofFile } from '../../../src/features/social/calledItStyle.js';

describe('public proof marks', () => {
  it('maps each sport, role and ground to a file that ships', () => {
    for (const sport of ['nba', 'ncaam', 'nfl']) for (const role of ['seal', 'receipt', 'avatar']) for (const light of [true, false]) {
      const f = proofFile(role, sport, light);
      expect(existsSync(join(process.cwd(), 'public/brand', f)), f).toBe(true);
    }
    expect(proofFile('receipt', 'ncaam', true)).toBe('proof/receipt_college_light.webp');
    expect(proofFile('avatar', 'nfl', false)).toBe('proof/avatar_nfl_dark.webp');
  });
});

