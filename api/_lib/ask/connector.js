/**
 * Ask Maximus data connector.
 *
 * Everything the agent knows about football comes through this interface.
 * The agent and its tools import only `getConnector()`; no provider code
 * (ESPN, the odds feed, nflverse, Supabase) lives outside a connector.
 * Men's college basketball is a second connector (./ncaam.js) with its own
 * read tools; the agent loop is the same.
 *
 * @typedef {object} AskDataConnector
 * @property {string} league
 * @property {() => Promise<{ board: object|null, asOf: number|null, stale: boolean }>} picks
 *           the week's picks board for games still to be played
 * @property {() => Promise<{ games: Array, week: number|null, asOf: number }>} games
 *           every game this week with score, state and consensus lines
 * @property {() => Promise<{ picks: Array, asOf: number }>} inPlay
 *           this week's recommended picks whose games have kicked off
 * @property {() => Promise<object|null>} record
 *           graded record: season, recent window and closing-line value
 * @property {(teamSlug: string) => Promise<{ injuries: Array, summary: object, asOf: number|null, stale: boolean }>} injuries
 * @property {() => Promise<{ teams: object, asOf: number|null }>} standings
 * @property {() => Promise<{ teams: Array, week: number|null, asOf: number|null }|null>} season
 *           every team's rating, projected wins, playoff chances and title price
 * @property {(teamSlug?: string) => Promise<{ headlines: Array, asOf: number|null }>} news
 *
 * Each call is made at most once per turn: a connector instance memoizes
 * its results, and the route creates one per request.
 */

import { getNflSlate } from '../nflSlate.js';
import { buildNflPicksBoard, getLatestNflPicksBoard } from '../nflPicksBuilder.js';
import { getWeekPicksInPlay } from '../nflWeekPicks.js';
import { getNflInjuries, summarizeTeamInjuries } from '../nflInjuries.js';
import { getNflStandings } from '../nflStandings.js';
import scorecardHandler from '../../nfl/picks/scorecard.js';
import seasonModelHandler from '../../nfl/season-model.js';
import { loadNflHeadlines } from '../../nfl/news/headlines.js';
import { getNflTeamBySlug } from '../../../src/sports/nfl/teams.js';
import { getMaxHeat } from '../maxHeat.js';
import { getNflModelData } from '../nflModelData.js';
import { createNcaamConnector } from './ncaam.js';
import { createNbaConnector } from './nba.js';

/** A stored board newer than this is used as is, without building. */
const BOARD_FRESH_MS = 15 * 60 * 1000;
/**
 * How long a turn waits for a fresh board before falling back to the stored
 * one. Short on purpose: the turn has one 50 second deadline and the model
 * still has to answer inside it.
 */
const BOARD_BUILD_WAIT_MS = 12_000;

const ms = (iso) => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? t : null;
};

/**
 * Run one of our own JSON route handlers in-process and return what it
 * sent. Resolves to null for anything but a 200, so a handler's error body
 * is never mistaken for data.
 */
export function callJsonHandler(handler, query = {}) {
  return new Promise((resolve, reject) => {
    let status = 200;
    const res = {
      setHeader() { return res; },
      status(code) { status = code; return res; },
      json(body) { resolve(status === 200 ? body : null); return res; },
      end() { resolve(null); return res; },
    };
    Promise.resolve(handler({ method: 'GET', query, headers: {}, url: '/' }, res)).catch(reject);
  });
}

function withTimeout(promise, waitMs) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), waitMs)),
  ]);
}

/**
 * The NFL connector, over the same builders the NFL pages use.
 *
 * `deps` exists for tests; production passes nothing.
 */
export function createNflConnector(deps = {}) {
  const d = {
    getSlate: getNflSlate,
    getLatestBoard: getLatestNflPicksBoard,
    buildBoard: buildNflPicksBoard,
    getInPlay: getWeekPicksInPlay,
    getInjuries: getNflInjuries,
    getStandings: getNflStandings,
    getScorecard: () => callJsonHandler(scorecardHandler, { days: '9' }),
    getSeason: () => callJsonHandler(seasonModelHandler),
    getHeadlines: loadNflHeadlines,
    getMaxHeat: getMaxHeat,
    getModel: getNflModelData,
    now: () => Date.now(),
    ...deps,
  };
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, Promise.resolve().then(fn));
    return memo.get(key);
  };

  return {
    league: 'nfl',

    picks: () => once('picks', async () => {
      const stored = await d.getLatestBoard().catch(() => null);
      const storedAt = ms(stored?.generatedAt);
      if (stored && storedAt != null && d.now() - storedAt <= BOARD_FRESH_MS) {
        return { board: stored, asOf: storedAt, stale: false };
      }
      // Same call the picks page makes, so chat can never publish or lock
      // anything the page would not.
      const built = await withTimeout(d.buildBoard().catch(() => null), BOARD_BUILD_WAIT_MS);
      const fresh = built?.board;
      if (fresh && built.source !== 'empty') {
        const at = ms(fresh.generatedAt) ?? d.now();
        return { board: fresh, asOf: at, stale: d.now() - at > BOARD_FRESH_MS };
      }
      if (stored) return { board: stored, asOf: storedAt, stale: true };
      return { board: fresh || null, asOf: fresh ? d.now() : null, stale: false };
    }),

    games: () => once('games', async () => {
      const slate = await d.getSlate();
      return { games: slate?.games || [], week: slate?.week ?? null, slate, asOf: d.now() };
    }),

    inPlay() {
      return once('inPlay', async () => {
        const { slate } = await this.games();
        // Chat answers for leans too, so a lean that has kicked off is still a pick it knows.
        const { picks } = await d.getInPlay(slate, { leans: true });
        const rank = (p) => (p.role === 'lean' ? 1 : 0);
        return { picks: [...(picks || [])].sort((a, b) => rank(a) - rank(b)), asOf: d.now() };
      });
    },

    record: () => once('record', async () => {
      const card = await d.getScorecard().catch(() => null);
      return card && !card._error ? card : null;
    }),

    injuries: (teamSlug) => once(`injuries:${teamSlug}`, async () => {
      const data = await d.getInjuries();
      const injuries = data?.teams?.[teamSlug] || [];
      return {
        injuries,
        summary: summarizeTeamInjuries(injuries),
        asOf: ms(data?.generatedAt),
        stale: !!data?.stale || data?.ok === false,
      };
    }),

    standings: () => once('standings', async () => {
      const data = await d.getStandings();
      return { teams: data?.teams || {}, asOf: ms(data?.generatedAt), stale: !!data?.stale };
    }),

    season: () => once('season', async () => {
      const data = await d.getSeason().catch(() => null);
      if (!data?.teams?.length) return null;
      return { teams: data.teams, week: data.week ?? null, asOf: ms(data.generatedAt) };
    }),

    /** Every team's record against the spread next to its actual record (atsForm.js), from the engine's week model. */
    ats() {
      return once('ats', async () => {
      // Same week the picks board reads (the slate's), so the table is through last week's games.
      const { slate } = await this.games().catch(() => ({ slate: null }));
      if (!slate?.week) return null;
      const model = await d.getModel({ seasonYear: slate.seasonYear, seasonType: slate.seasonType, week: slate.week }).catch(() => null);
      const table = model?.atsTable;
      if (!table || !Object.keys(table).length) return null;
      return { table, season: model.asOf?.season ?? null, throughWeek: model.lastPlayedWeek ?? null, asOf: d.now() };
      });
    },

    /** This week's MAX HEAT 5 (api/_lib/maxHeat.js), or an unpublished card. */
    maxHeat: () => once('maxHeat', async () => d.getMaxHeat().catch(() => null)),

    news: (teamSlug) => once(`news:${teamSlug || 'league'}`, async () => {
      const team = teamSlug ? getNflTeamBySlug(teamSlug) : null;
      const data = await d.getHeadlines({ team }).catch(() => null);
      return { headlines: data?.headlines || [], asOf: ms(data?.fetchedAt) };
    }),
  };
}

/** The connector for a league: the NFL, men's college basketball ('ncaam', in ./ncaam.js) or the NBA ('nba', in ./nba.js). */
export function getConnector(league = 'nfl') {
  if (league === 'ncaam') return createNcaamConnector();
  if (league === 'nba') return createNbaConnector();
  if (league !== 'nfl') throw new Error(`No Ask Maximus connector for ${league}`);
  return createNflConnector();
}
