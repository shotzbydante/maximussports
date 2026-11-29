import { describe, it, expect } from 'vitest';
import {
  gameQuestions, matchupQuestions, pickQuestions, boardQuestions, homePickQuestions,
  briefQuestions, slateQuestions, teamQuestions, recordQuestions,
} from './askPrompts.js';

const A = { nickname: 'Commanders' };
const H = { nickname: 'Cardinals' };

describe('askPrompts', () => {
  it('asks about the game by name, in the tense its state calls for', () => {
    expect(gameQuestions({ away: A, home: H })[0]).toBe('Who do you like in Commanders at Cardinals?');
    expect(gameQuestions({ away: A, home: H, status: 'live' })[0]).toBe('How is Commanders at Cardinals going?');
    expect(gameQuestions({ away: A, home: H, status: 'final' })[0]).toBe('What happened in Commanders at Cardinals?');
  });

  it('offers nothing when it cannot name what is on screen', () => {
    expect(gameQuestions({ away: A })).toEqual([]);
    expect(matchupQuestions({})).toEqual([]);
    expect(pickQuestions({})).toEqual([]);
    expect(teamQuestions(null)).toEqual([]);
  });

  it('names the pick, and the game when it knows it', () => {
    expect(pickQuestions({ label: 'ARI +6.5', away: A, home: H })).toEqual(['Why ARI +6.5?', 'What could beat ARI +6.5?', 'Break down Commanders at Cardinals']);
    expect(pickQuestions({ label: 'Over 38' })).toHaveLength(2);
  });

  it('switches the home picks row once games have kicked off', () => {
    expect(homePickQuestions()[0]).toBe('What are your best bets this week?');
    expect(homePickQuestions({ started: true })[0]).toBe('How are this week’s picks doing?');
  });

  it('keeps every row to two to four distinct questions', () => {
    const rows = [
      gameQuestions({ away: A, home: H }), gameQuestions({ away: A, home: H, status: 'live' }), gameQuestions({ away: A, home: H, status: 'final' }),
      matchupQuestions({ away: A, home: H }), pickQuestions({ label: 'ARI +6.5', away: A, home: H }), boardQuestions(),
      homePickQuestions(), homePickQuestions({ started: true }), briefQuestions(), slateQuestions(), teamQuestions(H), recordQuestions(),
    ];
    for (const row of rows) {
      expect(row.length).toBeGreaterThanOrEqual(2);
      expect(row.length).toBeLessThanOrEqual(4);
      expect(new Set(row).size).toBe(row.length);
    }
  });
});
