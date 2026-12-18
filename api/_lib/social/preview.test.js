import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPreviewCaption, buildPreviewDeck, buildPreviewXText, choosePreviewGame, marqueeGames, previewCampaign, slotName } from './preview.js';
import { textProblems } from './calledIt.js';
import { formatNeeds } from './job.js';
import { slidesFor } from './formatSlides.js';
import { formatOfCampaign } from './scorecard.js';
import { pickXSlides } from '../../../src/features/social/calledItStyle.js';
import { xLength } from './x.js';

// Five games of the week 15 board as the site served it on Dec 18 2026, trimmed to the fields the deck reads.
const GAMES = JSON.parse(readFileSync(new URL('./preview.fixture.json', import.meta.url), 'utf8'));
const SUNDAY = '2026-12-20';
const SUNDAY_10AM = new Date('2026-12-20T18:00:00Z');
const by = (abbr) => GAMES.find((g) => g.awayTeam.shortName === abbr);
const ASSETS = { palette: null, logo: 'data:,', logoNavy: 'data:,', mascot: null, logos: {}, proof: {}, font500: '', font700: '', font800: '' };

describe('marqueeGames', () => {
  it('picks the game alone in its window, not the afternoon games that share one', () => {
    expect(marqueeGames(GAMES, SUNDAY, SUNDAY_10AM).map((g) => g.awayTeam.shortName)).toEqual(['DET']);
  });

  it('goes by the Pacific day and leaves out a game about to start', () => {
    expect(marqueeGames(GAMES, '2026-12-19', new Date('2026-12-19T18:00:00Z')).map((g) => g.awayTeam.shortName)).toEqual(['CHI']);
    expect(marqueeGames(GAMES, SUNDAY, new Date('2026-12-21T00:40:00Z'))).toEqual([]);
    expect(marqueeGames(GAMES, '2026-12-22', SUNDAY_10AM)).toEqual([]);
  });

  it('previews the game asked for, marquee or not', () => {
    expect(choosePreviewGame(GAMES, SUNDAY, { gameId: by('DEN').gameId, now: SUNDAY_10AM }).awayTeam.shortName).toBe('DEN');
    expect(choosePreviewGame(GAMES, '2026-12-22', { now: SUNDAY_10AM })).toBeNull();
  });

  it('names the night windows and nothing else', () => {
    expect(slotName('2026-12-21T01:20Z')).toBe('Sunday Night Football');
    expect(slotName('2026-12-22T01:15Z')).toBe('Monday Night Football');
    expect(slotName('2026-12-20T01:20Z')).toBe('Saturday night');
    expect(slotName('2026-12-19T22:00Z')).toBe('Saturday showcase');
  });
});

describe('buildPreviewDeck', () => {
  const deck = buildPreviewDeck({ game: by('DET'), espn: { away: { color: '#0076b6' }, home: { color: '#4f2683' } }, date: SUNDAY, now: SUNDAY_10AM });

  it('carries the board\'s own numbers and calls a lean a lean', () => {
    expect(deck).toMatchObject({ kind: 'preview', sport: 'nfl', name: 'Lions at Vikings', slot: 'Sunday Night Football', when: 'Tonight', tipEt: '8:20 PM ET', network: 'NBC', allLeans: true, locked: 'Fri 9 AM PT' });
    expect(deck.calls.map((c) => [c.call, c.conviction.label, c.lean, c.ours, c.line])).toEqual([
      ['Lions +4.5', 'Lean', true, 'MIN by 1.4', 'MIN -4.5'],
      ['Over 45', 'Lean', true, '45.3 points', '45'],
    ]);
    // A lean never shows a win chance: it would read as a recommendation.
    expect(deck.calls.every((c) => c.winChance === null)).toBe(true);
    expect(deck.projection).toEqual({ home: '23.3', away: '21.9' });
    expect(deck.winner).toMatchObject({ prob: 0.663 });
    expect(deck.records.map((r) => [r.team.name, r.su, r.ats, r.last5])).toEqual([['Lions', '10-3', '6-6-1', 'WWLWL'], ['Vikings', '10-3', '7-6', 'WLWWL']]);
    expect(deck.drives[0].rows[2]).toMatchObject({ offLabel: 'Pass protection', defLabel: 'Pass rush', offGrade: 61, defGrade: 96, defRank: 1 });
    expect(deck.mismatch).toMatchObject({ def: 'Vikings', defLabel: 'Pass rush', off: 'Lions', favours: 'Vikings' });
    expect(deck.talent.rows[0]).toMatchObject({ off: 'Lions', offense: 'receivers', favours: 'Lions' });
    expect(deck.context).toMatchObject({ indoor: true, venue: 'U.S. Bank Stadium', weather: null });
    expect(deck.away.color).toBe('#0076b6');
    expect(deck.link).toBe('https://maximussports.ai/nfl/games/lions-at-vikings');
  });

  it('labels a recommended call with its conviction and win chance', () => {
    const d = buildPreviewDeck({ game: by('CHI'), date: '2026-12-19', now: new Date('2026-12-19T18:00:00Z') });
    const total = d.calls.find((c) => c.market === 'total');
    expect(total).toMatchObject({ call: 'Under 56.5', lean: false, recommended: true });
    expect(total.conviction.label).toBe('Top Play');
    expect(d.lead).toBe(total);
    expect(d.allLeans).toBe(false);
    expect(buildPreviewCaption(d)).toContain('our call is Bills -3 (lean) and Under 56.5 (Top Play)');
  });

  it('skips with no game or no call', () => {
    expect(buildPreviewDeck({ game: null, date: SUNDAY })).toEqual({ skip: 'no_marquee_game' });
    expect(buildPreviewDeck({ game: { ...by('DET'), picks: {} }, date: SUNDAY })).toEqual({ skip: 'no_call_yet' });
  });

  it('writes a caption inside the copy rules', () => {
    const caption = buildPreviewCaption(deck);
    expect(caption.split('\n')[0]).toBe('🏈 Lions at Vikings: our leans are Lions +4.5 and Over 45.');
    expect(caption).toContain('A lean is tracked and graded, but it is not a recommended pick.');
    expect(caption).toContain('Locked Fri 9 AM PT');
    expect(caption.match(/👇/g)).toHaveLength(1);
    expect(caption.match(/#\w+/g).length).toBeLessThanOrEqual(5);
    expect(caption).toMatch(/1-800-GAMBLER/);
    expect(textProblems(caption, buildPreviewXText(deck))).toEqual([]);
  });

  it('writes an X post that fits, with a tagged link to the game page', () => {
    const text = buildPreviewXText(deck);
    expect(xLength(text)).toBeLessThanOrEqual(250);
    expect(text.split('\n')[0]).toBe('🏈 Lions at Vikings: we lean Lions +4.5 and Over 45');
    expect(text).toContain('https://maximussports.ai/nfl/games/lions-at-vikings?utm_source=x&utm_medium=social&utm_campaign=preview_det_min_20261220');
    expect(formatOfCampaign(previewCampaign(deck))).toBe('preview');
  });

  it('draws seven slides, and X carries the cover, the numbers, the units and the records', () => {
    const slides = slidesFor({ ...deck, style: { theme: 'midnight', mascot: 'none', ink: 'auto' } }, ASSETS, { field: 'yards', start: 'kickoff' });
    expect(slides.map((s) => s.name)).toEqual(['cover', 'numbers', 'records', 'units', 'talent', 'context', 'cta']);
    expect(slides[0].html).toContain('Lions +4.5');
    expect(slides[1].html).toContain('not a recommended pick');
    expect(pickXSlides(slides.map((s) => s.name))).toEqual(['cover', 'numbers', 'units', 'records']);
  });
});

describe('the hero slot', () => {
  const settings = (preview) => ({ time_zone: 'America/Los_Angeles', formats: { board: { enabled: true, hour: 10, minute: 0 }, preview: { enabled: preview } } });

  it('asks for a preview first only when its automation is on', () => {
    expect(formatNeeds({ now: SUNDAY_10AM, settings: settings(true), made: new Set() })).toMatchObject([{ kind: 'board', slateDate: SUNDAY, preview: true }]);
    expect(formatNeeds({ now: SUNDAY_10AM, settings: settings(false), made: new Set() })).toMatchObject([{ kind: 'board', preview: false }]);
  });

  it('makes no board on a day whose preview is already made', () => {
    expect(formatNeeds({ now: SUNDAY_10AM, settings: settings(true), made: new Set([`preview|nfl|${SUNDAY}`]) })).toEqual([]);
  });
});

describe('a quarterback change', () => {
  const game = JSON.parse(JSON.stringify(GAMES.find((g) => g.awayTeam.shortName === 'DET')));
  game.quarterbacks.away = { starter: 'Hendon Hooker', changed: true, uncertain: true, reason: 'Hendon Hooker is listed questionable', primary: { name: 'Jared Goff', share: 0.9 } };
  const deck = buildPreviewDeck({ game, date: SUNDAY, now: SUNDAY_10AM });

  it('drops that team\'s quarterback grade, which belongs to the usual starter, and says who starts', () => {
    expect(deck.talent.rows.some((r) => r.offense === 'quarterback' && r.offAbbr === 'DET')).toBe(false);
    expect(deck.talent.rows.some((r) => r.offense === 'quarterback' && r.offAbbr === 'MIN')).toBe(true);
    expect(deck.context.quarterbacks.away).toMatchObject({ name: 'Hendon Hooker', inFor: 'Jared Goff' });
    expect(deck.context.notes[0]).toBe('Hendon Hooker starts at quarterback for the Lions in place of Jared Goff (Hendon Hooker is listed questionable).');
  });
});
