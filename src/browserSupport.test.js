/**
 * Safari before 16.4 (still on older iPhones, and so in Instagram's in-app
 * browser on them) cannot parse a regular-expression lookbehind. One in a
 * file the browser loads stops that whole file from loading: on Nov 27–28,
 * 2026 it took down the NFL picks page for those visitors.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { splitTeamMentions, teamsMentioned } from './components/nfl/home/format.js';
import { splitNbaTeamMentions } from './components/nba/home/nbaFormat.js';
import { splitSentences } from './features/nfl/contentStudio/text.js';

const SRC = __dirname;
// Email templates are built on the server and never reach a browser.
const SERVER_ONLY = [path.join(SRC, 'emails')];

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return SERVER_ONLY.includes(p) ? [] : files(p);
    return /\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

describe('code the browser loads', () => {
  it('has no regular-expression lookbehind', () => {
    const found = files(SRC)
      .filter((p) => /\(\?<[=!]/.test(fs.readFileSync(p, 'utf8')))
      .map((p) => path.relative(SRC, p));
    expect(found).toEqual([]);
  });
});

describe('team names in text', () => {
  it('splits NFL names out with the same boundaries as before', () => {
    expect(splitTeamMentions('The Bills host the Kansas City Chiefs.')).toEqual([
      { text: 'The ' }, { text: 'Bills', slug: 'bills' }, { text: ' host the ' }, { text: 'Kansas City Chiefs', slug: 'chiefs' }, { text: '.' },
    ]);
    expect(splitTeamMentions('Bills')).toEqual([{ text: 'Bills', slug: 'bills' }]);
    expect(splitTeamMentions('Bills/Chiefs, Bills')).toEqual([
      { text: 'Bills', slug: 'bills' }, { text: '/' }, { text: 'Chiefs', slug: 'chiefs' }, { text: ', ' }, { text: 'Bills', slug: 'bills' },
    ]);
    // Part of a longer word, or lower case, is not a team.
    expect(splitTeamMentions('Paying the bills, xBills and Bills2')).toEqual([{ text: 'Paying the bills, xBills and Bills2' }]);
    expect(splitTeamMentions('KC -3')).toEqual([{ text: 'KC -3' }]);
    expect(splitTeamMentions('KC -3', { abbrev: true })).toEqual([{ text: 'KC', slug: 'chiefs' }, { text: ' -3' }]);
    expect(teamsMentioned('Chiefs at Bills, then Chiefs again')).toEqual(['chiefs', 'bills']);
    expect(splitTeamMentions('')).toEqual([]);
  });

  it('splits NBA names out the same way', () => {
    const parts = splitNbaTeamMentions('The Heat beat the Sixers in the heat.');
    expect(parts.filter((p) => p.slug).map((p) => p.text)).toEqual(['Heat', 'Sixers']);
    expect(parts.map((p) => p.text).join('')).toBe('The Heat beat the Sixers in the heat.');
  });
});

describe('sentences', () => {
  it('break after . ! ? and never inside a number', () => {
    expect(splitSentences('Total is 40.5. Take the over! Why? Wind.')).toEqual(['Total is 40.5.', 'Take the over!', 'Why?', 'Wind.']);
    expect(splitSentences('One sentence only')).toEqual(['One sentence only']);
    expect(splitSentences('It hit 57.0% of the time. then lower case stays.')).toEqual(['It hit 57.0% of the time. then lower case stays.']);
    expect(splitSentences(null)).toEqual([]);
  });
});
