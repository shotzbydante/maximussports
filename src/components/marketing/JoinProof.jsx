/**
 * JoinProof: the reasons to give an email, inside a guest's email ask on an
 * ad landing page (/max-heat, and the sign-up wall on the NFL, NBA and
 * college picks pages).
 *
 * In December 2026 the MAX HEAT week 14 ad and the TNF receipts reel sent
 * 112 people in a day, 30 of them saw an email ask, and none gave an email.
 * The ask said what opens; it did not say why this site is worth an email.
 * So the ask now carries two things:
 *   - part="proof": the sport's recent record and its last two hits, from
 *     /api/picks/track-record (the same rules as the Called It posts: only a
 *     market with a winning record over a named window, never a loss). It
 *     renders nothing when the sport has no qualifying market.
 *   - part="plans": what a free account opens and what Pro adds.
 *   - part="line": the same record with its best hit, short enough for the
 *     ask under the first pick on the NFL, NBA and college picks pages. On
 *     Dec 28-29, 2026 four Google visitors saw an ask or its proof and left;
 *     the one who joined had tapped the record on the home page first.
 *
 * Events: join_proof_viewed { placement, sport, part, days, record } once per
 * part when half of it is on screen; join_proof_clicked { placement, sport,
 * cta: 'record' }.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { track } from '../../analytics/index';
import { PRO_PRICE_TEXT } from '../../features/account/upgrade';
import { fetchTrackRecord, unitsText, windowText, finalText, hitTeam } from '../trackRecord/trackRecordApi';
import s from './JoinProof.module.css';

const RECORD_HREF = { nfl: '/record', nba: '/nba/insights#record', ncaam: '/ncaam/insights#record' };
const MAX_HITS = 2;

/**
 * What a free account opens, by sport. Free is the whole platform, picks
 * included, so the list leads with that rather than with the picks alone.
 * The NFL one has the Thursday and Sunday email.
 */
const FREE = {
  nfl: ['Every game’s call, with the reasons', 'Team intel, fair prices, the record', 'Picks by email Thursday and Sunday', '10 Ask Maximus questions a day'],
  default: ['Every game’s call, with the reasons', 'Team intel, fair prices, the record', 'A Daily Brief on 3 teams you follow', '10 Ask Maximus questions a day'],
};
/**
 * What Pro adds, by sport. Only what Pro does today for that fan: pick
 * emails at the lock are NFL only, and the your-sportsbook price is on NFL
 * and college recommended picks, so the basketball lists say so.
 */
const PRO = {
  nfl: ['Each pick emailed the minute it locks', 'Every pick priced at your sportsbook', 'Follow every team you want'],
  nba: ['Follow every team, not just 3', 'College picks priced at your sportsbook', 'NFL picks emailed the minute they lock'],
  ncaam: ['Recommended picks priced at your sportsbook', 'Follow every team, not just 3', 'NFL picks emailed the minute they lock'],
};
const START = { nba: 'tip-off', ncaam: 'tip-off' };

function useSeen(ref, enabled, fire) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { fire(); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  // fire changes every render; enabled says when the part has drawn.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, enabled]);
}

function Logo({ team }) {
  if (!team) return null;
  if (!team.logo) return <span className={s.mono} aria-hidden="true">{(team.abbr || team.name || '?').slice(0, 3)}</span>;
  return <img src={team.logo} alt="" aria-hidden="true" width={22} height={22} className={s.logo} loading="lazy" decoding="async" />;
}

function Proof({ sport, placement, line = false }) {
  const part = line ? 'line' : 'proof';
  const maxHits = line ? 1 : MAX_HITS;
  const [card, setCard] = useState(undefined);
  const ref = useRef(null);

  useEffect(() => {
    let off = false;
    fetchTrackRecord().then((d) => { if (!off) setCard((d?.sports || []).find((x) => x.sport === sport) || null); });
    return () => { off = true; };
  }, [sport]);

  const lead = card?.stats?.[0];
  useSeen(ref, !!lead, () => track('join_proof_viewed', { placement, sport, part, days: card.days, record: lead.record, hits: Math.min(card.hits?.length || 0, maxHits) }));
  if (!lead) return null;
  const hits = (card.hits || []).slice(0, maxHits);

  return (
    <div className={`${s.proof} ${line ? s.line : ''}`} ref={ref} aria-label={`Our recent ${card.label || sport.toUpperCase()} record`}>
      <p className={s.proofHead}>
        <span className={s.badge}>We called it</span>
        <span className={s.when}>{windowText(card.days)}</span>
      </p>
      <p className={s.big}>
        <b className={s.rec}>{lead.record}</b> <b className={s.units}>{unitsText(lead.units)}</b>
        <span className={s.on}>on {lead.label}</span>
      </p>
      {hits.length > 0 && (
        <ul className={s.hits}>
          {hits.map((h) => {
            const t = hitTeam(h);
            return (
              <li key={`${h.gameId}-${h.market}`} className={s.hit}>
                <span className={s.hitLogo}>{t ? <Logo team={t} /> : <><Logo team={h.away} /><Logo team={h.home} /></>}</span>
                <span className={s.hitMain}><b>{h.pick}</b><small>{finalText(h)}</small></span>
                <span className={s.tick}>Hit</span>
              </li>
            );
          })}
        </ul>
      )}
      <p className={s.fine}>
        {line ? 'Losses stay on' : `Locked before ${START[sport] || 'kickoff'} at a real price. Losses stay on`}{' '}
        <Link to={RECORD_HREF[sport] || '/record'} onClick={() => track('join_proof_clicked', { placement, sport, cta: 'record' })}>the full record</Link>.
      </p>
    </div>
  );
}

function Plans({ sport, placement }) {
  const ref = useRef(null);
  useSeen(ref, true, () => track('join_proof_viewed', { placement, sport, part: 'plans' }));
  const free = FREE[sport] || FREE.default;
  return (
    <div className={s.plans} ref={ref}>
      <div className={`${s.plan} ${s.planFree}`}>
        <p className={s.planHead}><b>Free account</b><span>$0, no card</span></p>
        <p className={s.planSub}>The whole platform, picks included.</p>
        <ul className={s.list}>{free.map((t) => <li key={t}>{t}</li>)}</ul>
      </div>
      <div className={`${s.plan} ${s.planPro}`}>
        <p className={s.planHead}><b>Pro</b><span>{PRO_PRICE_TEXT}</span></p>
        <p className={s.planSub}>Tuned to you, and watching for you.</p>
        <ul className={s.list}>{(PRO[sport] || PRO.nfl).map((t) => <li key={t}>{t}</li>)}</ul>
      </div>
      <p className={s.plansFoot}>Start free. Upgrade any time, cancel any time.</p>
    </div>
  );
}

export default function JoinProof({ sport = 'nfl', placement, part = 'proof' }) {
  return part === 'plans' ? <Plans sport={sport} placement={placement} /> : <Proof sport={sport} placement={placement} line={part === 'line'} />;
}
