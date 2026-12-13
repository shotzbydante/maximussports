/**
 * The evidence behind a pick or lean, drawn instead of listed. One layout for
 * the NBA, the NFL and college basketball.
 *
 *   <KeyNumbers stats />                    the numbers that carry the call
 *   <Evidence evidence Logo renderText />   every line of reasoning under four
 *                                           heads, each led by a small chart
 *
 * `evidence` comes from features/picks/evidence.js. `Logo` draws a team's
 * logo and `renderText` puts logos beside the teams a sentence names, so
 * each sport passes its own.
 */

import e from './pickEvidence.module.css';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
const pct1 = (p) => `${(p * 100).toFixed(1)}%`;

export function KeyNumbers({ stats, inset = true }) {
  if (!stats || stats.length < 2) return null;
  const shown = stats.slice(0, 3);
  return (
    <div className={`${e.stats} ${inset ? '' : e.statsFlush}`} data-n={shown.length}>
      {shown.map((s) => (
        <div key={s.label} className={`${e.stat} ${s.tone ? e[s.tone] : ''}`}>
          <b>{s.value}</b>
          <span>{s.label}</span>
          {s.sub && <small>{s.sub}</small>}
        </div>
      ))}
    </div>
  );
}

/** The market number and ours on one scale, with the gap between them filled. */
function Scale({ chart }) {
  const { line, fair } = chart;
  const lo = Math.min(line, fair);
  const hi = Math.max(line, fair);
  const pad = Math.max(6, (hi - lo) * 0.6);
  const min = lo - pad;
  const span = hi + pad - min;
  const x = (v) => `${((v - min) / span) * 100}%`;
  const fairRight = fair >= line;
  return (
    <div className={e.scale} role="img" aria-label={`Projection ${r1(fair)} against a ${chart.lineLabel} of ${r1(line)}`}>
      <div className={e.scaleTrack}>
        <span className={e.scaleGap} style={{ left: x(lo), width: `${((hi - lo) / span) * 100}%` }} />
        <span className={`${e.scalePin} ${e.pinMarket}`} style={{ left: x(line) }} />
        <span className={`${e.scalePin} ${e.pinFair}`} style={{ left: x(fair) }} />
      </div>
      <div className={e.scaleLabels}>
        <span className={fairRight ? e.lblLeft : e.lblRight} style={{ left: x(line) }}><b>{r1(line)}</b> {chart.lineLabel}</span>
        <span className={`${e.lblFair} ${fairRight ? e.lblRight : e.lblLeft}`} style={{ left: x(fair) }}><b>{r1(fair)}</b> {chart.fairLabel}</span>
      </div>
      <p className={e.scaleGapText}>
        <b>{r1(Math.abs(fair - line))} points {fairRight ? 'higher' : 'lower'}</b>, which points {fairRight ? 'over' : 'under'}.
      </p>
    </div>
  );
}

function Table({ chart, Logo, nameOf }) {
  return (
    <table className={e.form}>
      <thead>
        <tr><th scope="col">Team</th>{chart.head.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
      </thead>
      <tbody>
        {chart.rows.map((row, i) => (
          <tr key={row.team?.slug || row.team?.name || i}>
            <th scope="row">
              <span className={e.formTeam}>
                {Logo && <Logo team={row.team} size={22} />}
                <span>{nameOf ? nameOf(row.team) : row.team?.name}</span>
                {row.note && <small>{row.note}</small>}
              </span>
            </th>
            {row.cells.map((c, j) => <td key={j} className={c.tone === 'up' ? e.cellUp : c.tone === 'strong' ? e.cellOff : ''}>{c.v}</td>)}
          </tr>
        ))}
        {chart.foot && (
          <tr className={e.formLine}>
            <th scope="row"><span>{chart.foot.label}</span></th>
            {chart.head.slice(1).map((c) => <td key={c} />)}
            <td>{chart.foot.value}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** Wins against losses, and where the shrunk win chance sits past a coin flip. */
function Record({ chart }) {
  const { record, prob } = chart;
  const n = record.won + record.lost;
  const raw = record.won / n;
  return (
    <div className={e.record}>
      <div className={e.recordBar} role="img" aria-label={`${record.won} won, ${record.lost} lost`}>
        <span className={e.recordWon} style={{ width: `${raw * 100}%` }}><b>{record.won.toLocaleString('en-US')}</b> won</span>
        <span className={e.recordLost}><b>{record.lost.toLocaleString('en-US')}</b> lost</span>
      </div>
      {isNum(prob) && prob >= 0.4 && (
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
  alert: <path d="M8 1.8 14.6 13a.8.8 0 0 1-.7 1.2H2.1a.8.8 0 0 1-.7-1.2L8 1.8Zm-.7 4.4v3.6h1.4V6.2H7.3Zm0 4.6v1.4h1.4v-1.4H7.3Z" fillRule="evenodd" />,
  scale: <path d="M8 2.2a.7.7 0 0 1 .7.7v.5l3.6.9 1.6 4.2a2.3 2.3 0 0 1-4.4 0l1.4-3.5-2.2-.5v7.3h2.3v1.4H5v-1.4h2.3V4.5l-2.2.5 1.4 3.5a2.3 2.3 0 0 1-4.4 0l1.6-4.2 3.6-.9v-.5a.7.7 0 0 1 .7-.7Z" />,
  weather: <path d="M2 5.2h7.2a1.6 1.6 0 1 0-1.6-1.6H6.2a3 3 0 1 1 3 3H2V5.2Zm0 3h10.2a2.4 2.4 0 1 1-2.4 2.4h1.4a1 1 0 1 0 1-1H2V8.2Z" />,
  dot: <circle cx="8" cy="8" r="2.6" />,
};

export function Evidence({ evidence, Logo, nameOf, renderText }) {
  if (!evidence || evidence.groups.length === 0) return null;
  return (
    <div className={e.evidence}>
      {evidence.groups.map((g) => (
        <section key={g.key} className={e.group} aria-label={g.title}>
          <h4 className={e.groupTitle}>{g.title}</h4>
          {g.chart?.type === 'scale' && <Scale chart={g.chart} />}
          {g.chart?.type === 'table' && <Table chart={g.chart} Logo={Logo} nameOf={nameOf} />}
          {g.chart?.type === 'record' && <Record chart={g.chart} />}
          {g.lines.length > 0 && (
            <ul className={e.lines}>
              {g.lines.map((l) => (
                <li key={l.key} className={`${e.line} ${l.tone ? e[l.tone] : ''}`}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{ICON[l.icon] || ICON.dot}</svg>
                  <span>{renderText ? renderText(l.text) : l.text}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/** The fold every ticket and row uses to open its evidence. */
export function TileNumbers({ stats }) {
  if (!stats || stats.length === 0) return null;
  return (
    <p className={e.tileStats}>
      {stats.slice(0, 2).map((s) => <span key={s.label} className={s.tone ? e[s.tone] : ""}><b>{s.value}</b>{s.label.toLowerCase()}</span>)}
    </p>
  );
}

export function EvidenceFold({ evidence, open = false, label = 'The full reasoning', className = '', withStats = false, ...rest }) {
  if (!evidence || evidence.groups.length === 0) return null;
  return (
    <details className={`${e.fold} ${className}`} open={open || undefined}>
      <summary>{label}</summary>
      {withStats && <KeyNumbers stats={evidence.stats} inset={false} />}
      <Evidence evidence={evidence} {...rest} />
    </details>
  );
}
