/**
 * The evidence behind an NBA pick or lean, drawn instead of listed.
 *
 *   <KeyNumbers pick />   three numbers that carry the call, always visible
 *   <Evidence pick />     every line of the engine's reasoning, grouped, each
 *                         group led by a small chart of the numbers it cites
 *
 * Nothing here is computed for show: every figure is read from the pick the
 * engine saved (projection, each team's recent games, the record behind the
 * call, the consensus price), and every sentence of `rationale.sections` is
 * printed in full under the chart it belongs to.
 */

import { NbaLogo } from './NbaTeamTag';
import { nbaNickname } from './nbaFormat';
import e from './nbaPickEvidence.module.css';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${r1(Math.abs(v))}`;
const pct1 = (p) => `${(p * 100).toFixed(1)}%`;
const odds = (v) => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));

function facts(pick) {
  const type = pick?.market?.type;
  const line = pick?.market?.line ?? pick?.totalDebug?.marketTotal ?? null;
  const fair = pick?.totalDebug?.fairTotal ?? pick?.expectedTotal ?? null;
  const record = pick?.outcome?.record || null;
  const prob = pick?.outcome?.prob ?? pick?.modelProb ?? null;
  const recommended = pick?.pickRole === 'hero' && !!record;
  return { type, line, fair, record, prob, recommended, price: pick?.market?.priceAmerican };
}

/* ── Key numbers ────────────────────────────────────────────────────── */

function Stat({ value, label, sub, tone }) {
  return (
    <div className={`${e.stat} ${tone ? e[tone] : ''}`}>
      <b>{value}</b>
      <span>{label}</span>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function KeyNumbers({ pick }) {
  const f = facts(pick);
  const tiles = [];
  if (f.type === 'total' && isNum(f.fair) && isNum(f.line)) {
    tiles.push(<Stat key="proj" value={r1(f.fair)} label="Our projection" sub={`${signed(f.fair - f.line)} vs the total`} tone="up" />);
  }
  if (f.type === 'runline') {
    const d = pick.spreadDebug;
    if (isNum(d?.ratingsHomeMargin)) {
      const m = pick.matchup || {};
      const fav = d.ratingsHomeMargin >= 0 ? m.homeTeam : m.awayTeam;
      tiles.push(<Stat key="rat" value={`${fav?.shortName || ''} by ${r1(Math.abs(d.ratingsHomeMargin))}`.trim()} label="Season margins" sub="with home court" />);
    }
  }
  if (f.recommended) {
    tiles.push(<Stat key="rec" value={`${f.record.won}-${f.record.lost}`} label={pick.outcome?.driver === 'rest' ? 'This spot since 2008' : pick.tier === 'tier1' ? 'Top Play totals' : 'Recommended totals'} sub={pick.outcome?.driver === 'rest' ? 'against the close' : 'this season, graded live'} />);
    if (isNum(f.prob)) tiles.push(<Stat key="prob" value={pct1(f.prob)} label="Win chance" sub="shrunk toward 50%" tone="up" />);
  } else if (f.type === 'moneyline') {
    if (isNum(f.prob)) tiles.push(<Stat key="prob" value={`${Math.round(f.prob * 100)}%`} label="Chance to win" sub="vig removed" />);
    if (isNum(f.price)) tiles.push(<Stat key="px" value={odds(f.price)} label="Consensus price" />);
  } else {
    if (isNum(f.line) && f.type === 'total') tiles.push(<Stat key="line" value={r1(f.line)} label="Market total" />);
    tiles.push(<Stat key="flip" value="≈ 50%" label="Win chance" sub="a lean, not a pick" tone="quiet" />);
  }
  if (tiles.length < 2) return null;
  return <div className={e.stats} data-n={tiles.length}>{tiles}</div>;
}

/* ── Charts ─────────────────────────────────────────────────────────── */

/** The market total and our projection on one scale, with the gap between them filled. */
function ProjectionScale({ line, fair, over }) {
  const lo = Math.min(line, fair);
  const hi = Math.max(line, fair);
  const pad = Math.max(6, (hi - lo) * 0.6);
  const min = lo - pad;
  const span = hi + pad - min;
  const x = (v) => `${((v - min) / span) * 100}%`;
  const fairRight = fair >= line;
  return (
    <div className={e.scale} role="img" aria-label={`Projection ${r1(fair)} against a total of ${r1(line)}`}>
      <div className={e.scaleTrack}>
        <span className={e.scaleGap} style={{ left: x(lo), width: `${((hi - lo) / span) * 100}%` }} />
        <span className={`${e.scalePin} ${e.pinMarket}`} style={{ left: x(line) }} />
        <span className={`${e.scalePin} ${e.pinFair}`} style={{ left: x(fair) }} />
      </div>
      <div className={e.scaleLabels}>
        <span className={fairRight ? e.lblLeft : e.lblRight} style={fairRight ? { left: x(line) } : { left: x(line) }}>
          <b>{r1(line)}</b> total
        </span>
        <span className={`${e.lblFair} ${fairRight ? e.lblRight : e.lblLeft}`} style={{ left: x(fair) }}>
          <b>{r1(fair)}</b> projection
        </span>
      </div>
      <p className={e.scaleGapText}><b>{r1(Math.abs(fair - line))} points {fair >= line ? 'higher' : 'lower'}</b>, which points {over ? 'over' : 'under'}.</p>
    </div>
  );
}

/** Each team's recent games against the posted total. */
function FormTable({ pick, line }) {
  const m = pick.matchup || {};
  const rows = [[m.awayTeam, pick.awayTeamForm], [m.homeTeam, pick.homeTeamForm]].filter(([, f]) => f?.sample > 0 && isNum(f.recentScoringAvg));
  if (rows.length === 0) return null;
  const over = pick.selection?.side === 'over';
  const isTotal = pick.market?.type === 'total';
  return (
    <table className={e.form}>
      <thead>
        <tr><th scope="col">Recent games</th><th scope="col">Scored</th><th scope="col">Allowed</th><th scope="col">{isTotal ? 'Combined' : 'Margin'}</th></tr>
      </thead>
      <tbody>
        {rows.map(([team, f]) => {
          const last = isTotal ? f.recentTotalAvg : f.recentMarginAvg;
          const agrees = isTotal && isNum(line) && isNum(last) ? (last >= line) === over : null;
          return (
            <tr key={team?.slug || team?.name}>
              <th scope="row">
                <span className={e.formTeam}>
                  <NbaLogo slug={team?.slug} src={team?.logo} size={20} />
                  <span>{nbaNickname(team?.slug) || team?.shortName || team?.name}</span>
                  <small>last {f.sample} {f.sample === 1 ? 'game' : 'games'}</small>
                </span>
              </th>
              <td>{Math.round(f.recentScoringAvg)}</td>
              <td>{Math.round(f.recentAllowedAvg)}</td>
              <td className={agrees === true ? e.cellUp : agrees === false ? e.cellOff : ''}>
                {isNum(last) ? (isTotal ? Math.round(last) : signed(last)) : '–'}
              </td>
            </tr>
          );
        })}
        {isTotal && isNum(line) && (
          <tr className={e.formLine}><th scope="row"><span>Tonight’s total</span></th><td /><td /><td>{r1(line)}</td></tr>
        )}
      </tbody>
    </table>
  );
}

/** Wins against losses, and where the shrunk win chance sits past a coin flip. */
function RecordBar({ record, prob }) {
  const n = record.won + record.lost;
  if (!n) return null;
  const raw = record.won / n;
  return (
    <div className={e.record}>
      <div className={e.recordBar} role="img" aria-label={`${record.won} won, ${record.lost} lost`}>
        <span className={e.recordWon} style={{ width: `${raw * 100}%` }}><b>{record.won}</b> won</span>
        <span className={e.recordLost}><b>{record.lost}</b> lost</span>
      </div>
      {isNum(prob) && (
        <div className={e.chance}>
          <div className={e.chanceTrack} role="img" aria-label={`Win chance ${pct1(prob)}; the raw record is ${pct1(raw)}`}>
            <span className={e.chanceFill} style={{ width: `${Math.min(100, ((prob - 0.4) / 0.4) * 100)}%` }} />
            <span className={e.chanceFlip} style={{ left: '25%' }} />
          </div>
          <div className={e.chanceLabels}>
            <span>50% coin flip</span>
            <span><b>{pct1(prob)}</b> win chance</span>
            <span>{pct1(raw)} raw record</span>
          </div>
        </div>
      )}
    </div>
  );
}

const ICON = {
  rest: <path d="M11.5 9.6A5 5 0 0 1 6.4 4.5 4.6 4.6 0 0 1 6.8 2.6 5.5 5.5 0 1 0 13.4 9.2a4.6 4.6 0 0 1-1.9.4Z" />,
  price: <path d="M2.5 8.2V3.5a1 1 0 0 1 1-1h4.7a1 1 0 0 1 .7.3l4.3 4.3a1 1 0 0 1 0 1.4l-4.7 4.7a1 1 0 0 1-1.4 0L2.8 8.9a1 1 0 0 1-.3-.7Zm3-2.2a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z" fillRule="evenodd" />,
  injuries: <path d="M8 1.8 14.6 13a.8.8 0 0 1-.7 1.2H2.1a.8.8 0 0 1-.7-1.2L8 1.8Zm-.7 4.4v3.6h1.4V6.2H7.3Zm0 4.6v1.4h1.4v-1.4H7.3Z" fillRule="evenodd" />,
  lean: <path d="M8 2.2a.7.7 0 0 1 .7.7v.5l3.6.9 1.6 4.2a2.3 2.3 0 0 1-4.4 0l1.4-3.5-2.2-.5v7.3h2.3v1.4H5v-1.4h2.3V4.5l-2.2.5 1.4 3.5a2.3 2.3 0 0 1-4.4 0l1.6-4.2 3.6-.9v-.5a.7.7 0 0 1 .7-.7Z" />,
  dot: <circle cx="8" cy="8" r="2.6" />,
};

function Line({ icon = 'dot', tone, children }) {
  return (
    <li className={`${e.line} ${tone ? e[tone] : ''}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{ICON[icon] || ICON.dot}</svg>
      <span>{children}</span>
    </li>
  );
}

const GROUPS = [
  { key: 'read', title: 'The read', keys: ['lean', 'projection', 'ratings', 'market', 'tracked'] },
  { key: 'form', title: 'Recent games', keys: ['recent', 'trend', 'form_away', 'form_home', 'margins'] },
  { key: 'record', title: 'Track record', keys: ['record', 'eras'] },
  { key: 'check', title: 'Before you bet', keys: ['rest', 'price', 'injuries'] },
];
const LINE_ICON = { rest: 'rest', price: 'price', injuries: 'injuries', lean: 'lean' };
const LINE_TONE = { injuries: 'warn', lean: 'warn' };

export function Evidence({ pick }) {
  const sections = pick?.rationale?.sections || [];
  if (sections.length === 0) return null;
  const f = facts(pick);
  const restIsRead = pick.outcome?.driver === 'rest';
  const groupOf = (key) => (key === 'rest' && restIsRead ? 'read' : (GROUPS.find((g) => g.keys.includes(key))?.key || 'read'));
  const by = new Map(GROUPS.map((g) => [g.key, []]));
  for (const s of sections) by.get(groupOf(s.key)).push(s);

  const chart = {
    read: f.type === 'total' && isNum(f.fair) && isNum(f.line)
      ? <ProjectionScale line={f.line} fair={f.fair} over={pick.selection?.side === 'over'} /> : null,
    form: <FormTable pick={pick} line={f.type === 'total' ? f.line : null} />,
    record: f.recommended ? <RecordBar record={f.record} prob={f.prob} /> : null,
    check: null,
  };

  return (
    <div className={e.evidence}>
      {GROUPS.map((g) => {
        const lines = by.get(g.key);
        if (lines.length === 0) return null;
        return (
          <section key={g.key} className={e.group} aria-label={g.title}>
            <h4 className={e.groupTitle}>{g.title}</h4>
            {chart[g.key]}
            <ul className={e.lines}>
              {lines.map((s) => <Line key={s.key} icon={LINE_ICON[s.key]} tone={LINE_TONE[s.key]}>{s.text}</Line>)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
