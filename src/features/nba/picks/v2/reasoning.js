/**
 * The reasoning printed with an NBA pick. Pure.
 *
 * Every sentence is built from numbers the engine already computed for the
 * pick (projection, each team's recent games, rest, the record behind the
 * call, the consensus price). No language model, and nothing the engine did
 * not read: there is no injury feed, and the last line says so.
 *
 * `bullets` is the long form, the same depth as the NFL picks: the read,
 * the evidence for it, how often reads like it have won, the context around
 * the game, the price, and what the model cannot see. `why` is the short
 * paragraph for a card and `whyShort` the one-liner.
 */

import { nbaNickname } from '../../../../sports/nba/teams.js';
import { recordText } from './outcome.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const pct = (p, d = 1) => `${(p * 100).toFixed(d)}%`;
const odds = (v) => (v > 0 ? `+${v}` : `${v}`);
const games = (n) => `${n} ${n === 1 ? 'game' : 'games'}`;
const poss = (name) => (/s$/.test(name) ? `${name}’` : `${name}’s`);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const nick = (t, fallback) => nbaNickname(t?.slug) || t?.name || t?.shortName || fallback;

/** A keyed line of reasoning, so a page can draw the number beside the sentence. */
const S = (key, text) => (text ? { key, text } : null);
const done = (out, sections) => {
  const list = sections.filter(Boolean);
  return { ...out, sections: list, bullets: list.map((x) => x.text) };
};

const NO_INJURIES = 'The model counts who sat out each team’s last game, not tonight’s injury report, so check the report on this game before tip.';

/** Where the projected total came from, in plain words. */
const TOTAL_SOURCE = {
  ratings_blend_v1: 'each team’s scoring and defense over the season, weighted to recent games, and last week’s scores',
  series_pace_v1: 'the scoring pace of this series',
  team_recent_v1: 'each team’s recent scoring',
  slate_baseline_v1: 'the league’s scoring this week',
};

function sourceText(modelSource) {
  const key = String(modelSource || '').split('+')[0];
  return TOTAL_SOURCE[key] || 'recent scoring';
}

/** "The Knicks played last night and the Celtics did not." Null when neither did, or rest is unknown. */
export function restSentence(rest, away, home) {
  if (!rest) return null;
  const a = rest.awayPlayedYesterday === true;
  const h = rest.homePlayedYesterday === true;
  if (a && h) return `Both teams played last night, so neither has the fresher legs.`;
  if (h) return `The ${home} played last night and the ${away} did not.`;
  if (a) return `The ${away} played last night and the ${home} did not.`;
  return null;
}

function priceSentence(pick) {
  const price = pick?.market?.priceAmerican;
  if (!isNum(price)) return null;
  const src = pick.priceSource ? pick.priceSource.replace(/^Consensus \((\d+) books\)$/, 'the consensus of $1 books').replace(/^Consensus$/, 'the market consensus') : 'the market consensus';
  return `Price ${odds(price)}, ${src}. Your book may differ, so take it only near that number.`;
}

function formLine(team, form) {
  if (!form || !(form.sample > 0) || !isNum(form.recentScoringAvg) || !isNum(form.recentAllowedAvg)) return null;
  return `${cap(team)}, last ${games(form.sample)}: ${Math.round(form.recentScoringAvg)} scored and ${Math.round(form.recentAllowedAvg)} allowed a game.`;
}

function marginClause(team, form) {
  if (!form || !(form.sample > 0) || !isNum(form.recentMarginAvg)) return null;
  const v = r1(Math.abs(form.recentMarginAvg));
  if (v === 0) return `the ${team} are level over their last ${games(form.sample)}`;
  return `the ${team} are ${form.recentMarginAvg > 0 ? 'plus' : 'minus'} ${v} a game over their last ${form.sample}`;
}

/* ── Totals ─────────────────────────────────────────────────────────── */

function totalFacts(pick) {
  const m = pick.matchup || {};
  const away = nick(m.awayTeam, 'road team');
  const home = nick(m.homeTeam, 'home team');
  const line = pick.market?.line ?? pick.totalDebug?.marketTotal ?? null;
  const fair = pick.totalDebug?.fairTotal ?? pick.expectedTotal ?? null;
  const over = pick.selection?.side === 'over';
  const af = pick.awayTeamForm;
  const hf = pick.homeTeamForm;
  const haveForm = af?.sample > 0 && hf?.sample > 0 && isNum(af.recentTotalAvg) && isNum(hf.recentTotalAvg);

  const projection = isNum(fair) && isNum(line)
    ? `Our projection is ${r1(fair)} points, from ${sourceText(pick.modelSource)}, against a total of ${line}: ${r1(Math.abs(fair - line))} ${fair >= line ? 'higher' : 'lower'}.`
    : null;
  const recent = haveForm && isNum(line)
    ? `The ${poss(away)} last ${games(af.sample)} averaged ${Math.round(af.recentTotalAvg)} combined points and the ${poss(home)} last ${hf.sample} averaged ${Math.round(hf.recentTotalAvg)}.`
    : null;
  const agree = pick.totalsTrendAgreement?.agreement;
  const trend = agree === 'agree'
    ? `Both teams’ recent games have run ${over ? 'over' : 'under'} this number on average.`
    : agree === 'mixed'
      ? `Only one of the two teams’ recent games points ${over ? 'over' : 'under'}, so the two do not fully agree.`
      : null;
  return { away, home, line, fair, over, af, hf, projection, recent, trend, agree };
}

function totalReasoning(pick, { tier, prob, record, rest }) {
  const f = totalFacts(pick);
  const label = pick.selection?.label || `${f.over ? 'Over' : 'Under'} ${f.line}`;
  const restLine = restSentence(rest, f.away, f.home);
  const lead = [S('projection', f.projection), S('recent', f.recent), S('trend', f.trend), S('form_away', formLine(f.away, f.af)), S('form_home', formLine(f.home, f.hf))];

  if (tier && record && isNum(prob)) {
    const kind = tier === 'tier1' ? 'Top Play' : 'Recommended';
    const rec = recordText(record);
    const track = `${kind} NBA totals have gone ${rec} this season, graded live. Win chance ${pct(prob)} after shrinking that record toward 50%.`;
    const read = isNum(f.fair) && isNum(f.line)
      ? `Our projection is ${r1(f.fair)} points against a total of ${f.line}${f.agree === 'agree' ? `, and both teams’ recent games have run ${f.over ? 'over' : 'under'} it` : ''}.`
      : `${label}.`;
    return done({
      why: `${read} ${kind} NBA totals are ${record.won}-${record.lost} this season, graded live.`,
      whyShort: isNum(f.fair) && isNum(f.line) ? `Projection ${r1(f.fair)}, total ${f.line}` : `${kind} total`,
    }, [...lead, S('record', track), S('rest', restLine), S('price', priceSentence(pick)), S('injuries', NO_INJURIES)]);
  }

  const note = 'A lean, not a pick. We tested this projection on every NBA game since 2012, and the side it pointed to won about half the time against the closing total. That is a coin flip, so we track and grade it but do not recommend it.';
  const read = f.projection || f.recent || `${label}.`;
  return done({ why: read, whyShort: 'Lean, coin flip', note },
    [S('lean', note), ...lead, S('rest', restLine), S('injuries', NO_INJURIES)]);
}

/* ── Spreads ────────────────────────────────────────────────────────── */

function ratingsSentence(pick, away, home) {
  const d = pick.spreadDebug;
  if (!d || !isNum(d.ratingsHomeMargin)) return null;
  const perGame = (name, r) => {
    const v = r1(Math.abs(r?.pointDiff));
    if (!isNum(v)) return null;
    if (v === 0) return `the ${name} are level on points this season`;
    return `the ${name} ${r.pointDiff > 0 ? 'outscore teams' : 'are outscored'} by ${v} a game this season`;
  };
  const a = perGame(away, d.awayRating);
  const h = perGame(home, d.homeRating);
  const season = a && h ? `${cap(a)} and ${h}. ` : '';
  const by = r1(Math.abs(d.ratingsHomeMargin));
  const fav = d.ratingsHomeMargin >= 0 ? home : away;
  if (d.modelParts) {
    // v3.4.0: the model's number, and what moved it.
    const bits = [];
    const sat = (team, n) => (n?.sat?.length ? `${n.sat.slice(0, 2).map((p) => p.name).join(' and ')} sat out the ${poss(team)} last game` : null);
    for (const x of [sat(away, d.modelNotes?.away), sat(home, d.modelNotes?.home)]) if (x) bits.push(x);
    const lead = by === 0 ? 'Our ratings make this a toss-up' : `Our ratings, with home court and rest, make the ${fav} ${by} better here`;
    return `${season}${lead}${bits.length ? `, counting that ${bits.join(' and ')}` : ''}.`;
  }
  if (!season) return null;
  const read = by === 0 ? 'Season margins and home court make this a toss-up.' : `Season margins and home court make the ${fav} ${by} better here.`;
  return `${season}${read}`;
}

function recentMargins(pick, away, home) {
  const a = marginClause(away, pick.awayTeamForm);
  const h = marginClause(home, pick.homeTeamForm);
  if (!a || !h) return null;
  return `Lately, ${a} and ${h}.`;
}

function spreadReasoning(pick, { tier, prob, record, rest, driver, fired, games: calGames }) {
  const m = pick.matchup || {};
  const away = nick(m.awayTeam, 'road team');
  const home = nick(m.homeTeam, 'home team');
  const side = pick.selection?.side;
  const team = side === 'home' ? home : away;
  const line = pick.market?.line;
  const lineText = !isNum(line) ? '' : line > 0 ? `+${line}` : line < 0 ? `${line}` : 'at pick’em';
  const ratings = ratingsSentence(pick, away, home);
  const recent = recentMargins(pick, away, home);

  if (driver === 'rest' && record && isNum(prob)) {
    const rec = recordText(record);
    const spot = `The ${home} played last night and the ${away} did not.`;
    return done({
      why: `${spot} Since 2012, road teams in that spot have covered ${rec} against the closing spread. Win chance ${pct(prob)} on ${away} ${lineText}, after shrinking that toward 50%.`,
      whyShort: tier ? `Rested road team, ${pct(prob, 0)} to cover` : 'Lean, rested road team',
    }, [
      S('rest', spot),
      S('record', `Since 2012, rested road teams against a home team on the second night of a back-to-back have covered the closing spread ${rec}. Win chance ${pct(prob)} after shrinking that toward 50%.`),
      S('eras', 'By era it has covered 52.5% (2012 to 2015), 48.5% (2016 to 2019), 50.6% (2020 to 2023) and 53.1% since. A bet needs 52.4% to break even.'),
      S('ratings', ratings),
      S('margins', recent),
      S('price', priceSentence(pick)),
      S('injuries', NO_INJURIES),
    ]);
  }

  if (driver === 'agree' && record && isNum(prob)) {
    const rec = recordText(record);
    const other = side === 'home' ? away : home;
    const WHY = {
      short: `The ${other} were the more short-handed team in their last game. Teams coming off a short-handed game have covered less often than the line expects.`,
      luck: `Opponents have shot unusually well from three against the ${team} over the last ten games. That tends to even out, and the line has not fully caught up.`,
      rest: `The ${home} played last night and the ${away} did not.`,
    };
    const list = (fired || []).filter((k) => WHY[k]);
    const count = list.length === 3 ? 'All three' : 'Two';
    const lead = `${count} of our three spread signals point to the ${team} ${lineText}, and none point the other way.`;
    return done({
      why: `${lead} Since 2012, sides like that have covered the closing spread ${rec}. Win chance ${pct(prob)} after shrinking that toward 50%.`,
      whyShort: tier ? `Signals agree, ${pct(prob, 0)} to cover` : 'Lean, signals agree',
    }, [
      S('agree', lead),
      ...list.map((k) => S(k, WHY[k])),
      S('record', `Since 2012, when two or more of these agree and none disagrees, that side has covered the closing spread ${rec}. Win chance ${pct(prob)} after shrinking that toward 50%. A bet needs 52.4% to break even.`),
      S('eras', 'By era it has covered 57.3% (2012 to 2015), 53.6% (2016 to 2019), 53.0% (2020 to 2023) and 55.1% since. About 115 games a season qualify.'),
      S('ratings', ratings),
      S('margins', recent),
      S('price', priceSentence(pick)),
      S('injuries', NO_INJURIES),
    ]);
  }

  const note = `A lean, not a pick. We tested this on ${isNum(calGames) ? calGames.toLocaleString('en-US') : 'thousands of'} games since 2012, and the side our ratings favored won about half the time against the closing spread. That is a coin flip, so we track and grade it but do not recommend it.`;
  const read = ratings
    ? `${ratings} The ${team} are ${!isNum(line) ? 'the side' : line > 0 ? `getting ${line}` : line < 0 ? `laying ${Math.abs(line)}` : 'at pick’em'}.`
    : (pick.rationale?.headline || `${pick.selection?.label || team}.`);
  return done({ why: read, whyShort: 'Lean, coin flip', note },
    [S('lean', note), S('ratings', read), S('margins', recent), S('rest', restSentence(rest, away, home)), S('injuries', NO_INJURIES)]);
}

/* ── Winner ─────────────────────────────────────────────────────────── */

function winnerReasoning(pick, { prob, rest }) {
  const m = pick.matchup || {};
  const away = nick(m.awayTeam, 'road team');
  const home = nick(m.homeTeam, 'home team');
  const team = pick.selection?.side === 'home' ? home : away;
  const why = `Most likely winner: ${team}, ${pct(prob, 0)} to win with the vig removed. Called for the record; our picks are spreads and totals.`;
  return done({ why, whyShort: `${team} to win, ${pct(prob, 0)}` }, [
    S('market', `The books, with the vig removed, give the ${team} a ${pct(prob, 0)} chance to win.`),
    S('tracked', 'Called for the record so you can see how often we name the winner. Our picks are spreads and totals.'),
    S('margins', recentMargins(pick, away, home)),
    S('rest', restSentence(rest, away, home)),
  ]);
}

/**
 * @param {object} pick  an NBA pick from makePick
 * @param {{ kind:'total'|'spread'|'winner', tier?:string|null, prob?:number, record?:{won,lost}|null,
 *           rest?:object|null, driver?:string|null, games?:number }} ctx
 * @returns {{ why:string, whyShort:string, bullets:string[], sections:Array<{key:string,text:string}>, note?:string }}
 */
export function nbaReasoning(pick, ctx = {}) {
  if (!pick) return { why: '', whyShort: '', bullets: [], sections: [] };
  if (ctx.kind === 'total') return totalReasoning(pick, ctx);
  if (ctx.kind === 'spread') return spreadReasoning(pick, ctx);
  return winnerReasoning(pick, ctx);
}
