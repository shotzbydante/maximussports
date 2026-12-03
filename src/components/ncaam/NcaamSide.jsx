/**
 * The NCAAM home page's side sections: the AP Top 25 with each team's
 * national title price, and the day's headlines in one tight list.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchChampionshipOdds } from '../../api/championshipOdds';
import { fetchHomeFast } from '../../api/home';
import { getTeamSlug } from '../../utils/teamSlug';
import { schoolName } from '../../features/ncaam/schoolName';
import { NcaamLogo } from './NcaamTeamTag';
import { SectionHead, Chevron } from '../nfl/home/HomeParts';
import { fmtOdds, timeAgo } from './ncaamFormat';
import { trackStoryOpen } from '../../analytics/sportEvents';
import h from '../nfl/home/home.module.css';

// Rank, logo, team, record, title price.
const COLS = { gridTemplateColumns: '18px 26px minmax(0, 1fr) 44px 58px' };
const short = schoolName;

/** AP Top 25: rank, team, record, and the price to win the national title. */
export function NcaamTop25({ top25 = [], limit = 10 }) {
  const [odds, setOdds] = useState({});
  useEffect(() => {
    let cancelled = false;
    fetchChampionshipOdds().then((d) => { if (!cancelled) setOdds(d?.odds || {}); });
    return () => { cancelled = true; };
  }, []);
  if (!top25 || top25.length === 0) return null;
  return (
    <section className={h.section} aria-label="AP Top 25">
      <SectionHead title="AP Top 25" />
      <div className={`${h.card} ${h.cardFlush}`}>
        {top25.slice(0, limit).map((t) => {
          const slug = getTeamSlug(t.name);
          const price = slug ? (odds[slug]?.bestChanceAmerican ?? odds[slug]?.american) : null;
          const row = (
            <>
              <span className={h.small} style={{ textAlign: 'right' }}>{t.rank}</span>
              <NcaamLogo src={t.logo} size={26} />
              <span className={h.raceName}>{short(t.name)}</span>
              <span className={h.raceShare}>{t.record || ''}</span>
              <span className={h.racePrice}>{typeof price === 'number' ? fmtOdds(price) : ''}</span>
            </>
          );
          return slug
            ? <Link key={`${t.rank}-${t.name}`} to={`/ncaam/teams/${slug}`} className={h.raceRow} style={COLS}>{row}</Link>
            : <div key={`${t.rank}-${t.name}`} className={h.raceRow} style={COLS}>{row}</div>;
        })}
        <Link to="/ncaam/trends" className={h.cardFoot}>
          <span>Full rankings, title odds and against-the-spread leaders</span>
          <Chevron size={12} />
        </Link>
      </div>
      <p className={h.fine}>The price is the shortest available to win the national title.</p>
    </section>
  );
}

export function NcaamHeadlines({ max = 7 }) {
  const [headlines, setHeadlines] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchHomeFast().then((d) => { if (!cancelled) setHeadlines(d?.headlines || []); }).catch(() => { if (!cancelled) setHeadlines([]); });
    return () => { cancelled = true; };
  }, []);
  if (headlines && headlines.length === 0) return null;
  return (
    <section className={h.section} aria-label="Headlines">
      <SectionHead title="Headlines" to="/ncaam/news" moreLabel="All news" />
      {headlines === null ? (
        <div className={h.skeleton} aria-busy="true" />
      ) : (
        <div className={`${h.card} ${h.cardFlush} ${h.storiesCap}`}>
          {headlines.slice(0, max).map((x, i) => (
            <a
              key={x.link}
              href={x.link}
              target="_blank"
              rel="noopener noreferrer"
              className={h.story}
              onClick={() => trackStoryOpen({ sport: 'ncaam', surface: 'ncaam_home', story: x, position: i })}
            >
              <span className={h.storyTitle}>{x.title}</span>
              <span className={h.storyMeta}><span>{[x.source, timeAgo(x.pubDate)].filter(Boolean).join(', ')}</span></span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
