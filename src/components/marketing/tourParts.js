/* The parts of the app, as PlatformTour lists them; CalledPick reuses a few. */

/** Each part of the app, in the order a new reader needs it. `page` is where the row is hidden. */
export const TOUR_PARTS = [
  { id: 'picks', page: 'nfl_insights', icon: '📋', to: '/nfl/insights', title: 'A call on every NFL game', body: 'Spread, over/under and moneyline on all of this week’s games, ranked strongest to weakest, with one line on why.' },
  { id: 'max_heat', page: 'max_heat', icon: '🔥', to: '/max-heat', title: 'MAX HEAT 5', body: 'Our five favorite picks of the week, tracked live while the games are on.' },
  { id: 'ask', page: 'ask', icon: '💬', to: '/ask', title: 'Ask Maximus', body: 'An AI assistant for any game: the line, the matchup, who is out, with the price and the reason.' },
  { id: 'games', icon: '🏈', to: '/nfl/games', title: 'Game pages', body: 'Every matchup broken down to the position group, with the forecast at the stadium.' },
  { id: 'record', icon: '📈', to: '/record', title: 'Graded in public', body: 'Every pick is locked at a real sportsbook price and graded against the final score, win or lose.' },
];
