/**
 * ReportCard: a model report card and signal scoreboard, as a public page
 * would show it, with public signal names. Not on the site yet: the admin
 * Picks engine page (/dashboard/engine) shows it as a draft so the admin can
 * decide what to expose. `card` is buildReportCard()'s output.
 *
 * Every sport's recommended record since the engines' cut-off, the last 30
 * days, how often our number beat the close, and leans on their own line.
 * Below it, each signal's record and recent form, and whether it is benched.
 */
import { recordText, unitsText } from '../../features/picks/reportCard';
import s from './ReportCard.module.css';

const SINCE = (iso) => {
  const d = iso ? new Date(`${iso}T12:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d) : '';
};
const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);
const tone = (u) => (u > 0 ? s.up : u < 0 ? s.down : '');

function SportCard({ c, since }) {
  const { season, last30, leans } = c;
  if (!season.picks && !leans.picks) return null;
  const close = season.close;
  return (
    <article className={s.card}>
      <p className={s.sport}>{c.name}</p>
      <p className={s.big}>
        <b>{recordText(season.record)}</b> <b className={tone(season.units)}>{unitsText(season.units)}</b>
      </p>
      <p className={s.sub}>Recommended picks since {since} · {pct(season.winRate)}{season.roi != null && ` · ${season.roi > 0 ? '+' : season.roi < 0 ? '−' : ''}${Math.abs(season.roi * 100).toFixed(1)}% ROI`}</p>
      <dl className={s.facts}>
        {last30.picks !== season.picks && (
          <div><dt>Last 30 days</dt><dd>{last30.picks ? <>{recordText(last30.record)} <span className={tone(last30.units)}>{unitsText(last30.units)}</span></> : '—'}</dd></div>
        )}
        <div><dt>Beat the close</dt><dd>{close?.moved ? `${close.beat} of ${close.moved}` : '—'}</dd></div>
        <div><dt>Leans, not picks</dt><dd>{leans.picks ? <>{recordText(leans.record)} <span className={tone(leans.units)}>{unitsText(leans.units)}</span></> : '—'}</dd></div>
      </dl>
    </article>
  );
}

export default function ReportCard({ card }) {
  if (!card?.sports) return null;
  const since = SINCE(card.since);
  const bySport = ['nfl', 'nba', 'ncaam'].map((k) => ({ k, list: (card.signals || []).filter((x) => x.sport === k) })).filter((g) => g.list.length);

  return (
    <section className={s.wrap} aria-labelledby="report-card-title">
      <h2 id="report-card-title" className={s.h2}>Model report card</h2>
      <p className={s.lede}>Every sport, every graded pick since {since}. Recommended picks and leans are counted apart. One unit a pick at the price we took.</p>
      <div className={s.grid}>
        {Object.values(card.sports).map((c) => <SportCard key={c.sport} c={c} since={since} />)}
      </div>

      {bySport.length > 0 && (
        <>
          <h3 className={s.h3}>Signal scoreboard</h3>
          <p className={s.lede}>
            Each kind of pick is graded on its own. One that falls below break-even ({pct(card.breakEven)}) over its recent run is benched:
            its picks are still made and graded, as leans, until it earns its way back.
          </p>
          <div className={s.table} role="table" aria-label="Signal scoreboard">
            <div className={`${s.row} ${s.head}`} role="row">
              <span role="columnheader">Signal</span><span role="columnheader">Record</span><span role="columnheader">Units</span><span role="columnheader">Recent</span>
            </div>
            {bySport.flatMap((g) => g.list).map((x) => (
              <div key={x.key} className={s.row} role="row">
                <span role="cell" className={s.name}>
                  {x.name}
                  <em className={x.benched ? s.benched : s.active}>{x.benched ? 'Benched' : 'Active'}</em>
                </span>
                <span role="cell">{recordText(x.record)}<small>{pct(x.winRate)}</small></span>
                <span role="cell" className={tone(x.units)}>{unitsText(x.units)}</span>
                <span role="cell">{x.last?.n ? <>{x.last.won}-{x.last.lost}<small>last {x.last.n}</small></> : '—'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
