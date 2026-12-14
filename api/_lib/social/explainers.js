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
    label: 'How we pick: the most likely outcome',
    kicker: 'How we pick',
    title: ['The likely', 'outcome.'],
    hook: 'We pick what is most likely to happen, then show you the price.',
    pages: [
      { h: 'Outcomes, not price gaps.', body: 'Each sport has its own engine. It looks for the result most likely to happen, from ratings, rest, weather and the market itself.', stat: ['1', 'question: what happens?'] },
      { h: 'Every call has a win chance.', body: 'It comes from how the same kind of spot has done over past seasons, held back toward 50% until the evidence is strong.', stat: ['%', 'on every call'] },
      { h: 'No strong spot, no pick.', body: 'A pick is recommended only when that win chance clears our bar. Some nights the board is short. That is the point.', stat: ['0', 'picks forced onto a slate'] },
    ],
    thread: [
      'How we pick: the most likely outcome, not a price gap 🧵',
      'Each sport has its own engine. It looks for the result most likely to happen, from ratings, rest, weather and the market itself.',
      'Every call carries a win chance, from how the same spot has done over past seasons. A pick is recommended only when that clears our bar. Some nights the board is short on purpose.',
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
    title: ['Three', 'tiers.'],
    hook: 'Not every pick on the board is a bet.',
    pages: [
      { h: 'Top Play.', body: 'The highest-confidence tier. There are only a few on a slate, and some slates have none.', stat: ['Tier 1', 'highest confidence'] },
      { h: 'Recommended.', body: 'Our win chance clears the bar to act on. These are the picks we stand behind.', stat: ['Tier 2', 'win chance clears the bar'] },
      { h: 'Lean.', body: 'The side we would take if we had to pick. It is tracked and graded like everything else, and it is not a recommendation.', stat: ['Tier 3', 'a side, not a bet'] },
    ],
    thread: [
      'Top Play, recommended, lean: what the three tiers on our board mean 🧵',
      'Top Play is the highest-confidence tier. A slate has only a few, and some have none.\n\nRecommended means our win chance clears the bar to act on.',
      'A lean is the side we would take if we had to pick. It is tracked and graded like everything else. It is not a recommendation.',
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
