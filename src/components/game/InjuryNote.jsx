/**
 * InjuryNote: one line on a pick card saying who may miss the game, linking
 * to the game page's full report. Renders nothing when neither team has
 * anyone listed, so a healthy game adds no clutter.
 */

import { Link } from 'react-router-dom';
import { track } from '../../analytics/index';
import { countsText, hasAbsence, namesText } from './injuryText';
import { useInjurySummary, gameReportPath } from './useInjurySummary';
import r from './GameReport.module.css';

/**
 * @param {object} props
 * @param {'nfl'|'nba'|'ncaam'} props.sport
 * @param {{ slug:string, abbrev?:string, name?:string }} props.away
 * @param {{ slug:string, abbrev?:string, name?:string }} props.home
 * @param {string} [props.gameId]
 * @param {string} [props.surface]
 * @param {boolean} [props.row] the quieter one-line form for compact game rows
 */
export default function InjuryNote({ sport, away, home, gameId, surface, row = false }) {
  const data = useInjurySummary(sport);
  const a = data?.teams?.[away?.slug];
  const h = data?.teams?.[home?.slug];
  const parts = [[away, a], [home, h]]
    .filter(([, s]) => s?.gameWeek > 0)
    .map(([t, s]) => ({ key: t.slug, label: t.abbrev || (sport === 'nba' && t.slug ? t.slug.toUpperCase() : '') || t.shortName || t.name, counts: countsText(s), names: namesText(s, row ? 1 : 2) }));
  if (parts.length === 0) return null;

  const warn = hasAbsence(a) || hasAbsence(h);
  const to = gameReportPath(sport, { away, home, gameId });
  const body = (
    <>
      <span className={r.noteDot} aria-hidden />
      <span className={r.noteText}>
        {!row && 'Injuries: '}
        {parts.map((p, i) => (
          <span key={p.key}>
            {i > 0 && ' · '}
            <b>{p.label}</b> {p.counts}{p.names ? ` (${p.names})` : ''}
          </span>
        ))}
      </span>
      {to && !row && <span className={r.noteGo}>Report</span>}
    </>
  );
  const cls = `${r.note} ${warn ? r.noteWarn : ''} ${row ? r.noteRow : ''}`;
  if (!to) return <p className={cls}>{body}</p>;
  return (
    <Link
      to={to}
      className={cls}
      aria-label={`Injury report for ${away?.name || away?.abbrev} at ${home?.name || home?.abbrev}`}
      onClick={() => track('injury_note_clicked', { sport, surface: surface || `${sport}_ticket`, warn })}
    >
      {body}
    </Link>
  );
}
