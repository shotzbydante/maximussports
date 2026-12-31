/**
 * Explainers: how the picks work, one idea at a time. Each topic is an
 * Instagram carousel (a cover, three or four plain pages, a closing slide) and
 * an X thread of the same points. Evergreen, so the text lives here; the owner
 * can edit the caption and the thread on the draft before it goes out.
 *
 * Voice: plain claims about the process, no promised results, no hype.
 */
import { ensureResponsibleLine } from '../../../src/features/contentStudio/voice.js';
import { THREAD_BREAK } from '../../../src/features/social/calledItStyle.js';
import { SITE } from './calledIt.js';

export const EXPLAINERS = {
  // Replaced the Dec 2026 "beat the fair price" topic: the engines now pick the most likely outcome.
  how_we_pick: {
    label: 'How we pick: tested against the closing line',
    kicker: 'How we pick',
    title: ['Tested,', 'then picked.'],
    hook: 'A pick has to come from something that has beaten the closing line.',
    pages: [
      { h: 'The closing line is the test.', body: 'The line at the start of a game is the market\'s best number. We replay every idea against it over past seasons before it can make a pick.', stat: ['1', 'test: beat the close'] },
      { h: 'Most ideas fail it.', body: 'Our own projections land on the right side of the closing line about half the time. That is a coin flip, so they are leans, not picks.', stat: ['50%', 'is a lean, not a pick'] },
      { h: 'What passed becomes a pick.', body: 'NBA spread signals that agree. NFL unders in strong wind while the total holds. In college, a number at least a point and a half better than the market.', stat: ['3', 'kinds of spot that passed'] },
      { h: 'No strong spot, no pick.', body: 'Every pick carries a win chance from that tested record, held back toward 50%. Some nights the board is short. That is the point.', stat: ['0', 'picks forced onto a slate'] },
    ],
    thread: [
      'How we pick: an idea has to beat the closing line before it can make a pick 🧵',
      'The line at the start of a game is the market\'s best number. We replay every idea against it over past seasons. Our own projections land on the right side about half the time, so they are leans, not picks.',
      'What passed: NBA spread signals that agree, NFL unders in strong wind while the total holds, and in college a number at least a point and a half better than the market.',
      'Every pick carries a win chance from that tested record, held back toward 50%. Some nights the board is short on purpose.',
    ],
  },
  graded_public: {
    label: 'How we grade, and why the record is public',
    kicker: 'How we grade',
    title: ['Locked.', 'Then graded.'],
    hook: 'A record only counts if you could not edit it.',
    pages: [
      { h: 'Locked before the start.', body: 'Every pick is saved with its line, price, book and time before the game begins. Nothing is added after.', stat: ['Before', 'tip-off or kickoff'] },
      { h: 'Graded after the final.', body: 'Win, loss or push against the locked number. One unit on every pick, so no result is weighted after the fact.', stat: ['1u', 'on every pick'] },
      { h: 'Posted in public.', body: 'The full record is on the site by sport and by market. The misses are there too.', stat: ['All', 'results, not highlights'] },
    ],
    thread: [
      'How we grade our picks, and why the record is public 🧵',
      'Locked: every pick is saved with its line, price, book and time before the game starts. Nothing is added after.',
      'Graded: win, loss or push against the locked number once the game is final. One unit on every pick, so nothing is weighted after the fact.',
      'Public: the full record is on the site by sport and market. The misses are there too.',
    ],
  },
  tiers: {
    label: 'Top Play, recommended and lean',
    kicker: 'How to read the board',
    title: ['Picks first.', 'Leans below.'],
    hook: 'Not every call on the board is a bet.',
    pages: [
      { h: 'Top Play.', body: 'The highest-confidence pick. There are only a few on a slate, and some slates have none.', stat: ['Top Play', 'highest confidence'] },
      { h: 'Recommended.', body: 'A spot that has beaten the closing line over past seasons, with a win chance that clears our bar. These are the picks we stand behind.', stat: ['Pick', 'tested and over the bar'] },
      { h: 'Lean.', body: 'The side our projection points to. Against the closing line that has been a coin flip, so it sits below the picks. It is tracked and graded, and it is not a recommendation.', stat: ['Lean', 'a side, not a bet'] },
      { h: 'The record keeps them apart.', body: 'Recommended picks have their own record for the last 7 days. Leans are graded beside it, and the ones that hit are marked.', stat: ['7', 'day record, picks only'] },
    ],
    thread: [
      'Top Play, recommended, lean: how to read our board 🧵',
      'Top Play is the highest-confidence pick. A slate has only a few, and some have none.\n\nRecommended means a spot that has beaten the closing line over past seasons, with a win chance that clears our bar.',
      'A lean is the side our projection points to. Against the closing line that has been a coin flip, so it sits below the picks. It is tracked and graded. It is not a recommendation.',
      'Recommended picks keep their own 7 day record. Leans are graded beside it, and the ones that hit are marked.',
    ],
  },
  variance: {
    label: 'Why a good pick still loses',
    kicker: 'Reading results',
    title: ['55% still', 'loses.'],
    hook: 'A good pick loses almost half the time.',
    pages: [
      { h: 'The math of a good pick.', body: 'A strong pick against the spread wins about 55 times in 100. That leaves 45 losses, and they do not arrive evenly.', stat: ['45', 'losses in every 100'] },
      { h: 'Weeks swing both ways.', body: 'A 3-7 week happens to winning records. So does 8-2. Neither says much by itself.', stat: ['3-7', 'happens. So does 8-2'] },
      { h: 'Judge the long run.', body: 'That is why we post every result and count units over weeks and months, not streaks.', stat: ['Units', 'over the long run'] },
    ],
    thread: [
      'Why a good pick still loses, and how to read a record 🧵',
      'A strong pick against the spread wins about 55 times in 100. That leaves 45 losses, and they do not arrive evenly.',
      'A 3-7 week happens to winning records. So does 8-2. Neither says much by itself. That is why we post every result and count units over weeks and months.',
    ],
  },
  units: {
    label: 'Why we count units, not just wins',
    kicker: 'Reading results',
    title: ['Count', 'units.'],
    hook: 'A winning record can still lose money.',
    pages: [
      { h: 'One unit per pick.', body: 'Every pick is graded as the same size bet at the price we locked. No bigger bets on the ones that won.', stat: ['1u', 'flat, every pick'] },
      { h: 'Price changes everything.', body: '6-4 laying -200 each time loses money. 5-5 at +150 makes it. Wins alone do not tell you which.', stat: ['6-4', 'can be a losing record'] },
      { h: 'Units keep it fair.', body: 'So every record we post carries units next to the wins and losses.', stat: ['+u', 'beside every record'] },
    ],
    thread: [
      'Why we count units, not just wins 🧵',
      'Every pick is graded as the same size bet, one unit, at the price we locked. No bigger bets on the ones that won.',
      'Price changes everything: 6-4 laying -200 each time loses money, and 5-5 at +150 makes it. So every record we post carries units next to the wins and losses.',
    ],
  },
  // Added Dec 30 2026 with the engines rebuilt on the closing line (new topics go last: the cycle runs in this order).
  signals_agree: {
    label: 'NBA spreads: when the signals agree',
    kicker: 'How we pick',
    title: ['When signals', 'agree.'],
    hook: 'One signal is a lean. Two that agree is a pick.',
    pages: [
      { h: 'Three NBA spread signals.', body: 'A team coming off a short-handed game. A team whose opponents have shot unusually well from three. A rested team against one that played last night.', stat: ['3', 'signals, each tested'] },
      { h: 'Alone, each is a lean.', body: 'Each one has covered a little more than half the time against the closing spread. That is not enough to recommend on its own.', stat: ['1', 'signal is not enough'] },
      { h: 'Together, a pick.', body: 'When two or more point to the same side and none points the other way, that side has covered the closing spread 539-446 since 2012.', stat: ['539-446', 'vs the closing spread'] },
      { h: 'Rare on purpose.', body: 'About 115 games a season qualify. The win chance is held back toward 50%, and the pick is graded in public like every other.', stat: ['115', 'games a season'] },
    ],
    thread: [
      'NBA spreads: one signal is a lean, two that agree is a pick 🧵',
      'We track three NBA spread signals: a team coming off a short-handed game, a team whose opponents have shot unusually well from three, and a rested team against one that played last night.',
      'Alone, each has covered a little more than half the time against the closing spread. Not enough to recommend.',
      'When two or more point to the same side and none the other way, that side has covered the closing spread 539-446 since 2012. About 115 games a season qualify. That is the pick.',
    ],
  },
  early_picks: {
    label: 'Early picks: the opening number',
    kicker: 'How to read the board',
    title: ['Early', 'picks.'],
    hook: 'The best number is often the first one.',
    pages: [
      { h: 'Lines move toward the close.', body: 'A game opens at one number and closes at another. In our replays the line moved toward our projection about twice as often as away from it.', stat: ['2x', 'as often our way'] },
      { h: 'An early pick is a call on a total.', body: 'When our projection is far from the early number, 3 or more points on an NFL total and 6 or more in the NBA, the board marks that side as an early pick.', stat: ['3+ / 6+', 'points, NFL and NBA totals'] },
      { h: 'It changes when the line does.', body: 'Still open, a better number available, or gone. Once the line has moved half a point our way, the early pick is closed.', stat: ['0.5', 'points and it is gone'] },
      { h: 'Graded on its own.', body: 'An early pick is not a recommended pick. It has its own record, against the number it was made at and against the close.', stat: ['Own', 'record, graded in public'] },
    ],
    thread: [
      'Early picks: why the first number is often the best one 🧵',
      'A game opens at one number and closes at another. In our replays the line moved toward our projection about twice as often as away from it.',
      'So when our projection is far from the early number, 3 or more points on an NFL total and 6 or more in the NBA, the board marks that side as an early pick, with the number it was made at.',
      'It changes with the line: still open, a better number, or gone once the line has moved half a point our way. It is not a recommended pick, and it keeps its own public record.',
    ],
  },
};
export const EXPLAINER_KEYS = Object.keys(EXPLAINERS);

/** The topic after `last` in the cycle (the first when there was none). */
export function nextExplainer(last) {
  const i = EXPLAINER_KEYS.indexOf(last);
  return EXPLAINER_KEYS[(i + 1) % EXPLAINER_KEYS.length];
}

export const explainerLink = (key, source = 'x') => `${SITE}/record?utm_source=${source}&utm_medium=social&utm_campaign=explainer_${key}`;

/** Topics renamed since they were posted. */
const RENAMED = { fair_price: 'how_we_pick' };
export const explainerKey = (topic) => RENAMED[topic] ?? topic;

export function buildExplainerDeck({ topic: asked, slateDate, style = null, now = new Date() }) {
  const topic = explainerKey(asked);
  const t = EXPLAINERS[topic];
  if (!t) return { skip: 'unknown_topic' };
  return {
    version: 1,
    kind: 'explainer',
    topic,
    topicLabel: t.label,
    // Drawn with the basketball court and mascot; it belongs to no one sport.
    sport: 'nba',
    sportLabel: 'Maximus Sports',
    slateDate,
    kicker: t.kicker,
    headline: t.title,
    subtitle: t.hook,
    pages: t.pages,
    rows: [],
    style,
    link: `${SITE}/record`,
    builtAt: now.toISOString(),
  };
}

/** Instagram caption: the hook, the points as a list, a save prompt, tags last. */
export function buildExplainerCaption(deck) {
  const t = EXPLAINERS[deck.topic];
  const lines = [
    `📌 ${deck.subtitle}`,
    deck.pages.map((p, i) => `${i + 1}. ${p.h} ${p.body}`).join('\n\n'),
    '💾 Save this for the next time a record looks too good.\n👉 The full public record is at the link in bio 🔗',
  ];
  const body = ensureResponsibleLine(lines.join('\n\n'));
  return `${body}\n\n#SportsBetting #BettingEducation #${t.kicker.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('').replace(/[^A-Za-z]/g, '')} #MaximusSports`;
}

/** The X thread as one text: posts separated by a line of three dashes, the link on the last. */
export function buildExplainerThread(deck) {
  const t = EXPLAINERS[deck.topic];
  return [...t.thread, `The record, every result included 👇\n${explainerLink(deck.topic)}`].join(THREAD_BREAK);
}
