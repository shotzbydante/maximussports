/**
 * TrackRecordShowcase — the "We called it" section on the logged-out home
 * page: one card per sport with its best lines over the last 7, 14 or 30
 * days and its best hits, updated from the graded picks every night.
 *
 * Only markets with a winning record in the window appear
 * (api/_lib/trackRecord.js, the same rules as the Called It posts), and the
 * section says so in plain words next to a link to the full record. A sport
 * with nothing that qualifies is left out; with none at all the section is
 * not shown.
 *
 * Events: track_record_viewed { surface: 'landing', sports } once;
 * track_record_clicked { surface: 'landing', sport, cta }.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MASCOTS } from '../../brand/mascots';
import { track } from '../../analytics/index';
import { fetchTrackRecord, unitsText, windowText, finalText, hitTeam } from './trackRecordApi';
import s from './TrackRecordShowcase.module.css';

const MASCOT = { nfl: 'football', nba: 'basketball', ncaam: 'basketball' };
/* League marks, on a transparent background. */
const LEAGUE_LOGO = {
  nfl: { src: '/nfl-logo.svg', alt: 'NFL', zoom: true },
  nba: { src: '/nba-logo.png', alt: 'NBA' },
  ncaam: { src: '/ncaa-logo.png', alt: 'NCAA college basketball' },
};
const RECORD_HREF = { nfl: '/record', nba: '/nba/insights#record', ncaam: '/ncaam/insights#record' };

function Logo({ team, size = 28 }) {
  if (!team) return null;
  if (!team.logo) return <span className={s.mono} style={{ width: size, height: size }} aria-hidden="true">{(team.abbr || team.name || '?').slice(0, 3)}</span>;
  return <img src={team.logo} alt="" aria-hidden="true" width={size} height={size} className={s.logo} loading="lazy" decoding="async" />;
}

function SportCard({ card, onClick }) {
  const [lead, next] = card.stats;
  return (
    <article className={s.card}>
      <img src={MASCOTS[MASCOT[card.sport]]?.render} alt="" aria-hidden="true" className={s.mascot} loading="lazy" decoding="async" />
      <header className={s.head}>
        <span className={s.league}><img src={LEAGUE_LOGO[card.sport].src} alt={LEAGUE_LOGO[card.sport].alt} width={36} height={36} data-zoom={LEAGUE_LOGO[card.sport].zoom ? '' : undefined} /></span>
        <span className={s.when}><b>{windowText(card.days)}</b><span>{card.range}</span></span>
      </header>
      <p className={s.big}><span className={s.rec}>{lead.record}</span> <span className={s.units}>{unitsText(lead.units)}</span></p>
      <p className={s.label}>on {lead.label}{lead.sub ? `, ${lead.sub}` : ''}</p>
      {next && <p className={s.next}><b>{next.record}</b> on {next.label} <span className={s.units}>{unitsText(next.units)}</span></p>}

      {card.hits.length > 0 && (
        <ul className={s.hits} aria-label="Recent hits">
          {card.hits.map((h) => {
            const t = hitTeam(h);
            return (
              <li key={`${h.gameId}-${h.market}`} className={s.hit}>
                <span className={s.hitLogo}>
                  {t ? <Logo team={t} /> : (<><Logo team={h.away} size={20} /><Logo team={h.home} size={20} /></>)}
                </span>
                <span className={s.hitMain}>
                  <b>{h.pick}</b>
                  <small>{[finalText(h), h.reason.replace(/^\d+ total, /, '').replace(/\.$/, '')].filter(Boolean).join(' · ')}</small>
                </span>
                <span className={s.tick}>Hit</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className={s.foot}>
        <Link to={card.path} className={s.cta} onClick={onClick(card.sport, 'picks')}>Today&rsquo;s {card.short} picks</Link>
        <Link to={RECORD_HREF[card.sport]} className={s.rlink} onClick={onClick(card.sport, 'record')}>Full record</Link>
      </div>
    </article>
  );
}

export default function TrackRecordShowcase({ signupTo, btnClass }) {
  const [data, setData] = useState(null);
  const seen = useRef(false);

  useEffect(() => {
    let off = false;
    fetchTrackRecord().then((d) => { if (!off) setData(d); });
    return () => { off = true; };
  }, []);

  useEffect(() => {
    const list = data?.sports || [];
    if (!list.length || seen.current) return;
    seen.current = true;
    track('track_record_viewed', { surface: 'landing', sports: list.map((c) => `${c.sport}:${c.days}`).join(',') });
  }, [data]);

  const sports = data?.sports || [];

  if (!sports.length) return null;
  const onClick = (sport, cta) => () => track('track_record_clicked', { surface: 'landing', sport, cta });

  return (
    <section id="called-it" className={s.section} aria-labelledby="called-it-title">
      <div className={s.top}>
        <div>
          <ul className={s.leagues} aria-label="Leagues">
            {sports.map((c) => (
              <li key={c.sport} className={s.leagueLg}><img src={LEAGUE_LOGO[c.sport].src} alt={LEAGUE_LOGO[c.sport].alt} width={44} height={44} data-zoom={LEAGUE_LOGO[c.sport].zoom ? '' : undefined} /></li>
            ))}
          </ul>
          <p className={s.kicker}>Recent track record</p>
          <h2 className={s.h2} id="called-it-title">We called it.</h2>
        </div>
        <p className={s.aside}>
          Picks locked before the game at a real sportsbook price, then graded against the final score.
          Updated every morning.
        </p>
      </div>
      <div className={s.grid} data-count={sports.length}>
        {sports.map((c) => <SportCard key={c.sport} card={c} onClick={onClick} />)}
      </div>
      <div className={s.after}>
        <Link to={signupTo} className={btnClass} onClick={onClick('all', 'signup')}>Get every pick free</Link>
        <p className={s.fine}>
          Shown here: markets with a winning record over the window named on each card. Every pick, win or
          lose, stays on the record. Pro emails each pick the minute it locks. Past results do not guarantee
          future ones. 21+.
        </p>
      </div>
    </section>
  );
}
