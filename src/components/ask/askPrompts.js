/**
 * askPrompts — the questions the Ask chips offer, by where they sit.
 *
 * Every question names what is on screen (the pick, the game, the team), so
 * it reads as the obvious next thing to ask and Maximus has enough to answer
 * without a follow-up. Each list is ordered most useful first; a row shows
 * two to four. All of them are questions the agent's tools can answer.
 */

const nick = (t) => t?.nickname || t?.name || '';
const gameName = (away, home) => `${nick(away)} at ${nick(home)}`;

/** At the top of a game page. status: 'upcoming' | 'live' | 'final'. */
export function gameQuestions({ away, home, status } = {}) {
  if (!nick(away) || !nick(home)) return [];
  const g = gameName(away, home);
  if (status === 'live') return [`How is ${g} going?`, `How are your picks on ${g} doing?`, `Any injuries that matter in ${g}?`];
  if (status === 'final') return [`What happened in ${g}?`, `How did your picks on ${g} do?`];
  return [`Who do you like in ${g}?`, `Any injuries that matter in ${g}?`, `What is the total in ${g}, and which way do you lean?`];
}

/** Under the roster comparison on a game page. */
export function matchupQuestions({ away, home } = {}) {
  if (!nick(away) || !nick(home)) return [];
  return [
    `Where do the ${nick(away)} have the edge on the ${nick(home)}?`,
    `Where do the ${nick(home)} have the edge on the ${nick(away)}?`,
    `Which matchup decides ${gameName(away, home)}?`,
  ];
}

/** On one pick. */
export function pickQuestions({ label, away, home } = {}) {
  if (!label) return [];
  const g = nick(away) && nick(home) ? gameName(away, home) : null;
  return [`Why ${label}?`, `What could beat ${label}?`, g ? `Break down ${g}` : null].filter(Boolean);
}

/** Top of the picks board. */
export const boardQuestions = () => ['What are your best bets this week?', 'Which pick do you like most, and why?', 'What is the MAX HEAT 5?'];

/** Under the picks on NFL home. started: some of the week's picks have kicked off. */
export const homePickQuestions = ({ started = false } = {}) => (started
  ? ['How are this week’s picks doing?', 'What are your best bets still to play?', 'How are the MAX HEAT 5 doing?']
  : ['What are your best bets this week?', 'Which pick do you like most, and why?', 'What is the MAX HEAT 5?']);

/** Under the brief on NFL home. */
export const briefQuestions = () => ['What is the biggest NFL news today?', 'Which injuries matter most this week?', 'Who is the Super Bowl favorite?'];

/** Under the week's games on NFL home. */
export const slateQuestions = () => ['Which game is the closest call this week?', 'Which underdog do you like this week?', 'Which total do you like most?'];

/** On a team page. */
export function teamQuestions(team) {
  const n = nick(team);
  if (!n) return [];
  return [`How do the ${n} look this week?`, `Who is hurt on the ${n}?`, `Will the ${n} make the playoffs?`, `What is the latest ${n} news?`];
}

/** On the record. */
export const recordQuestions = () => ['What is your record this season?', 'How did your last picks do?', 'Are you beating the closing line?'];
