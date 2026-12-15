/**
 * GameReport: the injury report for both teams and the headlines about the
 * game, on every game page. One component for the NFL, NBA and college
 * basketball so the three read the same way.
 *
 * The pick engines do not adjust for injuries. This sits beside the picks so
 * a reader can see what the model cannot.
 */

import { useEffect, useRef, useState } from 'react';
import { fetchGameReport } from '../../api/gameReport';
import { track } from '../../analytics/index';
import { ago, countsText, returnText, updatedText } from './injuryText';
import r from './GameReport.module.css';

const TOPIC = { injury: 'Injury', preview: 'Preview' };
const SHOWN = 6;
const GAME_WEEK = ['out', 'doubtful', 'questionable', 'dayToDay', 'other'];

function Player({ p }) {
  const detail = [p.injury, p.returnDate ? `back around ${returnText(p.returnDate)}` : null].filter(Boolean).join(', ');
  return (
    <li className={r.player}>
      <span className={`${r.status} ${r[`s_${p.status}`] || ''}`}>{p.statusLabel}</span>
      <span className={r.who}>
        <span className={r.name}>{p.name}{p.position && <span className={r.pos}>{p.position}</span>}</span>
        {detail && <span className={r.detail}>{detail}</span>}
        {p.comment && <span className={r.comment}>{p.comment}</span>}
      </span>
    </li>
  );
}

function TeamColumn({ team, side, sport }) {
  const [all, setAll] = useState(false);
  const players = side?.players || [];
  const current = players.filter((p) => GAME_WEEK.includes(p.status));
  const reserve = players.filter((p) => p.status === 'ir');
  const visible = all ? current : current.slice(0, SHOWN);
  const counts = countsText(side?.summary);
  return (
    <div className={r.team}>
      <div className={r.teamHead}>
        <span className={r.teamName}>{team.logo}{team.name}</span>
        <span className={`${r.count} ${counts ? '' : r.countQuiet}`}>{!side?.listed ? 'No report' : counts || 'No one listed'}</span>
      </div>
      {!side?.listed ? (
        <p className={r.none}>
          {sport === 'ncaam'
            ? 'No injury report is published for this team. College programs are not required to file one.'
            : 'The injury report for this team is not available right now.'}
        </p>
      ) : current.length === 0 ? (
        <p className={r.none}>No one is listed as out, doubtful or questionable.</p>
      ) : (
        <ul className={r.players}>
          {visible.map((p) => <Player key={p.id} p={p} />)}
        </ul>
      )}
      {current.length > SHOWN && !all && (
        <button type="button" className={r.more} onClick={() => setAll(true)}>Show all {current.length}</button>
      )}
      {reserve.length > 0 && (
        <details className={r.reserve}>
          <summary>{reserve.length} on injured reserve</summary>
          <p>{reserve.map((p) => (p.position ? `${p.name} (${p.position})` : p.name)).join(', ')}</p>
        </details>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className={r.card} aria-busy="true">
      <div className={r.teams}>
        {[0, 1].map((i) => (
          <div key={i} className={r.team}>
            <div className={`${r.bone} ${r.boneHead}`} />
            <div className={r.bone} /><div className={r.bone} /><div className={`${r.bone} ${r.boneShort}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * @param {object} props
 * @param {'nfl'|'nba'|'ncaam'} props.sport
 * @param {{ slug:string, name:string, logo?:React.ReactNode }} props.away
 * @param {{ slug:string, name:string, logo?:React.ReactNode }} props.home
 * @param {string} [props.gameId] the ESPN game id, for college games
 * @param {string} [props.surface] where it is shown, for analytics
 */
export default function GameReport({ sport, away, home, gameId, surface }) {
  const [data, setData] = useState(undefined);
  const seen = useRef(false);

  useEffect(() => {
    if (!away?.slug || !home?.slug) return undefined;
    let cancelled = false;
    fetchGameReport({ sport, away: away.slug, home: home.slug, gameId, awayName: away.name, homeName: home.name })
      .then((d) => { if (!cancelled) setData(d); });
    return () => { cancelled = true; };
  }, [sport, away?.slug, home?.slug, gameId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!data || seen.current) return;
    seen.current = true;
    track('game_report_viewed', {
      sport,
      surface: surface || `${sport}_game_page`,
      players_listed: (data.injuries?.away?.summary?.gameWeek || 0) + (data.injuries?.home?.summary?.gameWeek || 0),
      headlines: (data.news || []).length,
    });
  }, [data, sport, surface]);

  if (!away?.slug || !home?.slug) return null;
  const inj = data?.injuries;
  const news = data?.news || [];
  const stamp = updatedText(inj?.generatedAt);

  return (
    <section className={r.section} id="report" aria-label="Injury report and news">
      <div className={r.head}>
        <div>
          <h2 className={r.title}>Injury report and news</h2>
          <p className={r.sub}>
            Who may miss this game, from each team’s report on ESPN, and what is being written about it.
            Our picks do not adjust for injuries, so read this before you act on one.
          </p>
        </div>
        {stamp && <span className={r.stamp}>{stamp}{inj?.stale ? ', may be out of date' : ''}</span>}
      </div>

      {data === undefined ? <Skeleton /> : !inj ? (
        <div className={r.card}><p className={r.none}>The injury report could not be loaded. Try again in a minute.</p></div>
      ) : (
        <div className={r.card}>
          <div className={r.teams}>
            <TeamColumn team={away} side={inj.away} sport={sport} />
            <TeamColumn team={home} side={inj.home} sport={sport} />
          </div>
          {news.length > 0 && (
            <div className={r.news}>
              <h3 className={r.newsTitle}>Latest on this game</h3>
              <ul className={r.newsList}>
                {news.map((n, i) => (
                  <li key={n.id}>
                    <a
                      className={r.newsItem}
                      href={n.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track('game_report_news_clicked', { sport, position: i + 1, topic: n.topic || 'other', source: n.source })}
                    >
                      <span className={r.newsHeadline}>{n.title}</span>
                      <span className={r.newsMeta}>
                        {TOPIC[n.topic] && <span className={`${r.topic} ${n.topic === 'injury' ? r.topicInjury : ''}`}>{TOPIC[n.topic]}</span>}
                        <span>{[n.source, ago(n.publishedAt)].filter(Boolean).join(' · ')}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
