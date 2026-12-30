/**
 * The picks-first layout shared by the NBA, NFL and college home pages.
 *
 * Top to bottom, each group under its own heading so a reader can tell at a
 * glance what is a bet and what is not:
 *
 *   WeekRecord      the last seven days: the recommended picks' record, whole
 *   Recommended     the picks, each with its reasons (WhyList)
 *   EarlyPicks      our number against the opening line, live only while the
 *                   number holds (features/picks/lineHistory.js earlyStatus)
 *   Leans           the side we prefer everywhere else, then the leans that
 *                   hit this week (LeanHits) beside the leans' full record
 *
 * The game-by-game board lives on the Picks and Games tabs (ExploreLinks).
 */
import { Link } from 'react-router-dom';
import h from '../nfl/home/home.module.css';
import s from './picksFirst.module.css';

const rec = (t) => (t ? `${t.won}-${t.lost}${t.push ? `-${t.push}` : ''}` : null);
const graded = (t) => (t ? t.won + t.lost + t.push : 0);
const units = (u) => `${u > 0 ? '+' : ''}${Number(u).toFixed(1)}u`;
const md = (ymd) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${ymd}T12:00:00Z`));

const TONE = { pick: 'tonePick', early: 'toneEarly', lean: 'toneLean' };

/** A heading for one group of calls. tone: pick | early | lean */
export function GroupHead({ tone = 'pick', title, count = null, note = null }) {
  return (
    <div className={`${s.group} ${s[TONE[tone]] || ''}`}>
      <h3 className={s.groupTitle}>
        <span className={s.mark} aria-hidden="true" />
        {title}
        {count != null && <span className={s.groupCount}>{count}</span>}
      </h3>
      {note && <p className={s.groupNote}>{note}</p>}
    </div>
  );
}

/** The last seven days of recommended picks: the whole record, by market, with units. */
export function WeekRecord({ recent, to }) {
  if (recent === undefined) return <div className={s.recordSkeleton} aria-busy="true" />;
  if (!recent) return null;
  const r = recent.recommended;
  const n = graded(r);
  const range = `${md(recent.from)} to ${md(recent.to)}`;
  const markets = [['runline', 'Spreads'], ['total', 'Totals']].filter(([k]) => graded(r.byMarket?.[k]) > 0);
  const Body = to ? Link : 'div';
  return (
    <Body {...(to ? { to } : {})} className={s.record} aria-label={`Recommended picks, last ${recent.days} days`}>
      <div className={s.recordLead}>
        <span className={s.recordKicker}>Recommended picks, last {recent.days} days</span>
        <span className={s.recordRange}>{range}</span>
      </div>
      {n === 0 ? (
        <p className={s.recordNone}>No recommended pick has been graded in the last {recent.days} days.</p>
      ) : (
        <div className={s.recordRow}>
          <span className={s.recordBig}>{rec(r)}</span>
          <span className={`${s.recordUnits} ${r.units > 0 ? s.up : r.units < 0 ? s.down : ''}`}>{units(r.units)}</span>
          {markets.length > 1 && markets.map(([k, label]) => (
            <span key={k} className={s.recordPart}><b>{rec(r.byMarket[k])}</b> {label.toLowerCase()}</span>
          ))}
          {markets.length === 1 && <span className={s.recordPart}>all {markets[0][1].toLowerCase()}</span>}
        </div>
      )}
    </Body>
  );
}

/** The first reasons behind a pick, in full view on the home page. */
export function WhyList({ pick, skip = null, max = 3, render = (t) => t }) {
  const rows = (pick?.rationale?.bullets || []).filter((b) => b && b !== skip).slice(0, max);
  if (rows.length === 0) return null;
  return (
    <div className={s.why}>
      <span className={s.whyTitle}>Why we like it</span>
      <ul>{rows.map((r) => <li key={r}>{render(r)}</li>)}</ul>
    </div>
  );
}

function HitTeam({ team }) {
  return (
    <span className={s.hitTeam}>
      {team?.logo && <img src={team.logo} alt="" width="16" height="16" loading="lazy" />}
      {team?.abbr || team?.name}
    </span>
  );
}

/** The leans that hit in the last seven days, highlighted, beside the leans' whole record. */
export function LeanHits({ recent }) {
  const l = recent?.leans;
  if (!l || graded(l) === 0) return null;
  const hits = l.hits || [];
  return (
    <div className={s.hits}>
      <p className={s.hitsLead}>
        <span className={s.hitBadge}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Leans that hit
        </span>
        <span><b>{l.won}</b> of {l.won + l.lost} in the last {recent.days} days ({rec(l)}).</span>
      </p>
      {hits.length > 0 && (
        <ul className={s.hitList}>
          {hits.map((x) => (
            <li key={`${x.gameId}|${x.market}`} className={s.hit}>
              <span className={s.hitPick}>{x.pick}</span>
              <span className={s.hitGame}>
                <HitTeam team={x.away} /> {x.awayScore}, <HitTeam team={x.home} /> {x.homeScore}
                <span className={s.hitDate}>{md(x.date)}</span>
              </span>
              {x.reason && <span className={s.hitWhy}>{x.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const lineText = (v) => (v === 0 ? 'PK' : v > 0 ? `+${v}` : `${v}`);
function earlyText(e, line, nameOf) {
  if (line == null) return null;
  if (e.market === 'total') return `${e.side === 'over' ? 'Over' : 'Under'} ${line}`;
  const team = e.side === 'home' ? e.home : e.away;
  return `${nameOf(team) || (e.side === 'home' ? 'Home' : 'Away')} ${lineText(e.side === 'home' ? line : -line)}`;
}
const STATE = {
  open: { chip: 'Number still there', tone: 'chipOpen' },
  better: { chip: 'Better number now', tone: 'chipOpen' },
  gone: { chip: 'Line moved, number gone', tone: 'chipGone' },
};

/**
 * Early picks: our side at the number a game opened at, 3+ points from our
 * projection. Each one changes with the line: once the market has moved half
 * a point or more toward our side, the early number is gone and it says so.
 */
const EARLY_NOTE = 'Our side at the opening number, when it opened 3 or more points from our projection. In replays these won 53 to 55% at the opener and about half at the close, so each one counts only while the number holds. A test since Dec 30, graded apart from the picks above.';

export function EarlyPicks({ early = [], nameOf = (t) => t?.name, when = () => '', to, max = 6, note = EARLY_NOTE }) {
  if (!early.length) return null;
  const live = early.filter((e) => e.state !== 'gone').length;
  return (
    <>
      <GroupHead
        tone="early"
        title="Early picks"
        count={live > 0 ? `${live} live` : 'none live'}
        note={note}
      />
      <ul className={s.earlyList}>
        {early.slice(0, max).map((e) => {
          const st = STATE[e.state] || STATE.open;
          const gone = e.state === 'gone';
          const now = earlyText(e, e.nowLine, nameOf);
          const Row = to ? Link : 'div';
          return (
            <li key={`${e.gameId}|${e.market}`}>
              <Row {...(to ? { to } : {})} className={`${s.early} ${gone ? s.earlyGone : ''}`}>
                <span className={s.earlyTop}>
                  <span className={`${s.earlyChip} ${s[st.tone]}`}>{gone ? 'Was an early pick' : 'Early pick'}</span>
                  <span className={`${s.earlyChip} ${s[st.tone]}`}>{st.chip}</span>
                </span>
                <span className={s.earlyPick}>{earlyText(e, e.openLine, nameOf)}</span>
                <span className={s.earlyGame}>{nameOf(e.away)} at {nameOf(e.home)}{when(e.startTime) ? `, ${when(e.startTime)}` : ''}</span>
                <span className={s.earlyNums}>
                  <span><b>{e.market === 'total' ? e.openLine : lineText(e.side === 'home' ? e.openLine : -e.openLine)}</b> opened</span>
                  <span><b>{e.nowLine == null ? '–' : e.market === 'total' ? e.nowLine : lineText(e.side === 'home' ? e.nowLine : -e.nowLine)}</b> now</span>
                  <span><b>{e.gap}</b> pts from our number</span>
                </span>
                <span className={s.earlyNote}>
                  {gone
                    ? `The line has moved ${e.moved} toward our side since it opened. ${now} is no longer the early number, so this is not a pick at the current line.`
                    : e.state === 'better'
                      ? `The line has moved ${Math.abs(e.moved)} the other way, so ${now} is a better number than the opener.`
                      : e.moved === 0 || e.moved == null ? 'The line has not moved since it opened.' : 'The line is within half a point of the opener.'}
                </span>
              </Row>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Where the game-by-game board lives. */
export function ExploreLinks({ links = [] }) {
  if (!links.length) return null;
  return (
    <nav className={s.explore} aria-label="Explore game by game">
      <span className={s.exploreLead}>Explore game by game</span>
      {links.map((l) => <Link key={l.to} to={l.to} className={s.exploreLink}>{l.label}</Link>)}
    </nav>
  );
}

const MARKET = { runline: 'Spread', total: 'Total', moneyline: 'To win' };

/** A lean as a small tile, for a sport with no tile of its own. */
export function LeanTileLite({ pick, to, when = () => '', nameOf = (t) => t?.name }) {
  const m = pick.matchup || {};
  const why = pick.whyShort || pick.rationale?.whyShort || null;
  return (
    <Link to={to} className={h.tile} role="listitem">
      <span className={h.chipRow}>
        <span className={h.chip}>{MARKET[pick.market?.type] || 'Pick'}</span>
        <span className={h.chip}>Lean</span>
      </span>
      <div>
        <div className={h.team}><span className={h.pickLabel}>{pick.selection?.label}</span></div>
        <div className={h.pickGame}>
          <span>{nameOf(m.awayTeam)} at {nameOf(m.homeTeam)}</span>
          <span>{when(m.startTime)}</span>
        </div>
      </div>
      {why && <p className={h.pickWhy}>{why}</p>}
    </Link>
  );
}
