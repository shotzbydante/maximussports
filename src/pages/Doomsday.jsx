/**
 * Doomsday — the basketball locks from the "It's Doomsday for the sportsbooks"
 * Instagram carousel (Dec 15-16, 2026), on one public page.
 *
 * Built like /max-heat: the picks lead, each with its price, book and the two
 * reasons from the slides, then one email ask (record, then Free vs Pro), the
 * rules the engines pick by, the public record, and the home page's tour for
 * a signed-out visitor. Picks are static (src/features/doomsday/doomsdayPicks.js).
 *
 * Events: doomsday_viewed, doomsday_dwell {seconds}, doomsday_pick_click
 * {n, sport, target}, doomsday_email_shown; email sign-ups carry placement
 * 'doomsday'.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/seo/SEOHead';
import ConfirmEmailBar from '../components/common/ConfirmEmailBar';
import AskChips from '../components/ask/AskChips';
import { useAuth } from '../context/AuthContext';
import { track } from '../analytics/index';
import useEmailSignup from '../features/account/useEmailSignup';
import { grantGuestPass, readGuestPass } from '../features/account/guestPass';
import PlatformTour from '../components/marketing/PlatformTour';
import JoinProof from '../components/marketing/JoinProof';
import TrackRecordShowcase from '../components/trackRecord/TrackRecordShowcase';
import { DOOMSDAY, DOOMSDAY_PICKS, ROLE_LABEL } from '../features/doomsday/doomsdayPicks';
import s from './Doomsday.module.css';

const HERE = '/doom';
const DWELL_MARKS = [5, 15, 30, 60];
const SIGNUP = `/settings?next=${encodeURIComponent(HERE)}`;
const GAME_HOURS = 3;

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const SPORTS = [
  { sport: 'ncaam', title: 'College basketball locks', logo: '/ncaa-logo.png', board: '/ncaam/insights', boardLabel: 'Every college game today' },
  { sport: 'nba', title: 'NBA leans', logo: '/nba-logo.png', board: '/nba/insights', boardLabel: 'Every NBA game today',
    note: 'No NBA pick cleared the Top Play bar these nights, so these are leans: our side, tracked and graded, not a recommended bet.' },
];

function usePageMeasure() {
  useEffect(() => {
    track('doomsday_viewed', { campaign: DOOMSDAY.campaign, picks: DOOMSDAY_PICKS.length });
    let seen = 0;
    let next = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      seen += 1;
      if (seen >= DWELL_MARKS[next]) {
        track('doomsday_dwell', { seconds: DWELL_MARKS[next] });
        next += 1;
        if (next >= DWELL_MARKS.length) clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);
}

function tipText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function stateOf(pick, now) {
  const start = new Date(pick.startTime).getTime();
  if (now < start) return 'upcoming';
  if (now < start + GAME_HOURS * 3600e3) return 'live';
  return 'done';
}

function PickCard({ pick, n, now, board }) {
  const state = stateOf(pick, now);
  const click = (target) => () => track('doomsday_pick_click', { n, sport: pick.sport, target, role: pick.role, state });
  return (
    <li className={s.pick}>
      <div className={s.pickTop}>
        <span className={s.num}>{n}</span>
        <span className={`${s.role} ${s[`role_${pick.role}`]}`}>{ROLE_LABEL[pick.role]}</span>
        <span className={s.status}>
          {state === 'upcoming' && <span className={s.when}>{tipText(pick.startTime)}{pick.network ? ` · ${pick.network}` : ''}</span>}
          {state === 'live' && <span className={s.live}><i /><b>In play</b></span>}
          {state === 'done' && <Link className={s.graded} to="/record" onClick={click('record')}>See the result</Link>}
        </span>
      </div>
      <div className={s.pickMain}>
        <span className={s.logos} aria-hidden="true">
          <img src={pick.away.logo} alt="" width="36" height="36" loading="lazy" />
          <img src={pick.home.logo} alt="" width="36" height="36" loading="lazy" />
        </span>
        <div className={s.pickText}>
          <h3 className={s.label}>{pick.label}</h3>
          <p className={s.price}>
            {signed(pick.price)}{pick.book ? ` at ${pick.book}` : ''}
            {pick.winChance && <span className={s.win}>{pick.winChance} to win</span>}
          </p>
        </div>
      </div>
      <p className={s.matchup}>{pick.away.name} at {pick.home.name}</p>
      <ul className={s.why}>
        {pick.why.map((w) => <li key={w}>{w}</li>)}
      </ul>
      <div className={s.cardFoot}>
        <AskChips items={pick.asks.slice(0, 1)} label="" source="doomsday_pick" sport={pick.sport} league={pick.sport} detail={{ n }} />
        <Link className={s.boardLink} to={board} onClick={click('board')}>Full board →</Link>
      </div>
    </li>
  );
}

function EmailCard() {
  const { user } = useAuth();
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit: onSubmit } = useEmailSignup({
    placement: 'doomsday', sport: 'ncaam', next: HERE,
    onSent: (value) => { grantGuestPass(value); setSentTo(value); },
  });
  const [hadPass] = useState(() => Boolean(readGuestPass()));
  const ref = useRef(null);
  const show = !user && (sentTo || !hadPass);

  useEffect(() => {
    if (!show || sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { track('doomsday_email_shown', {}); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [show, sentTo]);

  if (!show) return null;

  if (sentTo) {
    return (
      <section className={s.email} role="status" id="get-the-picks" data-launcher-clear="">
        <h2 className={s.emailTitle}>You’re in. Every board is open.</h2>
        <p className={s.emailText}>Every college and NBA game, with the call and the reasons. Confirm your email from your inbox to keep it.</p>
        <Link className={s.submit} to="/ncaam/insights" onClick={() => track('doomsday_board_opened', { sport: 'ncaam' })}>See every college game</Link>
        <ConfirmEmailBar email={sentTo} next={HERE} placement="doomsday" />
      </section>
    );
  }
  return (
    <section className={s.email} ref={ref} id="get-the-picks" data-launcher-clear="">
      <p className={s.emailKicker}>Free · No password, no card</p>
      <h2 className={s.emailTitle}>Join the takeover.</h2>
      <p className={s.emailText}>
        Enter your email and every board opens now: a call on every college and NBA game, with the reasons, the prices and the graded record.
      </p>
      <JoinProof sport="ncaam" placement="doomsday" part="proof" />
      <form className={s.form} onSubmit={onSubmit} noValidate>
        <label className={s.srOnly} htmlFor="doomsday-email">Email address</label>
        <input
          id="doomsday-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder="you@example.com" value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'doomsday-email-error' : undefined}
          data-email-capture="doomsday"
        />
        <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Sending…' : 'Unlock every game'}</button>
        {error && <p className={s.error} id="doomsday-email-error" role="alert">{error}</p>}
      </form>
      <JoinProof sport="ncaam" placement="doomsday" part="plans" />
      <p className={s.emailFoot}>The boards open right away; confirm from your inbox later. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
    </section>
  );
}

export default function Doomsday() {
  usePageMeasure();
  const { user, loading: authLoading } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const guest = !authLoading && !user;
  const groups = SPORTS.map((sp) => ({ ...sp, picks: DOOMSDAY_PICKS.filter((p) => p.sport === sp.sport) }));
  const numberOf = new Map(groups.flatMap((g) => g.picks).map((p, i) => [p.id, i + 1]));
  const card = (sp) => (p) => <PickCard key={p.id} pick={p} n={numberOf.get(p.id)} now={now} board={sp.board} />;

  return (
    <div className={s.page}>
      <SEOHead
        title="It’s Doomsday for the Sportsbooks: This Week’s Basketball Locks | Maximus Sports"
        description="Maximus Sports’ college basketball and NBA picks for Dec 15-16, each with its price, sportsbook and reasons, locked before tip-off and graded in public."
      />
      <div className={s.inner}>
        <header className={s.hero}>
          <img className={s.mascot} src="/brand/doomsday/maximus-doom.webp" alt="" width="614" height="720" />
          <div className={s.heroText}>
            <p className={s.kicker}>Basketball locks · {DOOMSDAY.window}</p>
            <h1 className={s.h1}>
              <span className={s.h1Top}>It’s Doomsday</span>
              <span className={s.h1Gold}>for the sportsbooks</span>
            </h1>
            <p className={s.sub}>…{DOOMSDAY.sub}</p>
            <div className={s.tally}>
              {SPORTS.map((sp) => {
                const picks = DOOMSDAY_PICKS.filter((p) => p.sport === sp.sport);
                return (
                  <span key={sp.sport} className={s.tallyItem}>
                    <img src={sp.logo} alt="" width="28" height="28" />
                    <b>{picks.length}</b> {sp.sport === 'nba' ? 'NBA' : 'NCAAM'}
                  </span>
                );
              })}
            </div>
          </div>
        </header>

        {groups.map((sp, i) => {
          const { picks } = sp;
          if (!picks.length) return null;
          return (
            <section key={sp.sport} className={s.group} aria-labelledby={`doom-${sp.sport}`}>
              <div className={s.groupHead}>
                <span className={s.groupLogo}><img src={sp.logo} alt="" width="40" height="40" /></span>
                <h2 className={s.groupTitle} id={`doom-${sp.sport}`}>{sp.title}</h2>
              </div>
              {sp.note && <p className={s.legend}>{sp.note}</p>}
              <ol className={s.list} start={numberOf.get(picks[0].id)}>
                {picks.slice(0, i === 0 ? 1 : picks.length).map(card(sp))}
              </ol>
              {i === 0 && guest && <EmailCard />}
              {i === 0 && picks.length > 1 && (
                <ol className={s.list} start={numberOf.get(picks[1].id)}>
                  {picks.slice(1).map(card(sp))}
                </ol>
              )}
            </section>
          );
        })}

        <section className={s.rules} aria-labelledby="doom-rules">
          <p className={s.kicker}>The Doom protocol</p>
          <h2 className={s.rulesTitle} id="doom-rules">How Maximus picks them</h2>
          <ol className={s.ruleList}>
            {DOOMSDAY.rules.map((r, i) => (
              <li key={r.title}><span className={s.ruleNum}>{i + 1}</span><div><b>{r.title}</b><p>{r.body}</p></div></li>
            ))}
          </ol>
          <div className={s.records}>
            {DOOMSDAY.record.map((r) => (
              <div key={r.sport} className={s.recordTile}>
                <span className={s.recordValue}>{r.value}</span>
                <span className={s.recordLabel}>{r.label}</span>
                <span className={s.recordSub}>{r.sub}</span>
              </div>
            ))}
          </div>
          <Link className={s.recordLink} to="/record">Every pick and every result, losses too →</Link>
        </section>

        <TrackRecordShowcase signupTo={SIGNUP} btnClass={s.submit} />

        {!guest && (
          <section className={s.more}>
            <h2 className={s.moreTitle}>Ask about anything else on the board.</h2>
            <AskChips tone="dark" source="doomsday_more" label="" sport="ncaam" league="ncaam"
              items={['What are your best college basketball bets today?', 'Which NBA total do you like most tonight?', 'What is your record this season?']} />
          </section>
        )}

        {guest && <PlatformTour page="doomsday" next={HERE} />}

        <footer className={s.foot}>
          <p>Prices are as locked. Lines move, so check before you bet. Every pick and every result is on <Link to="/record">the record</Link>.</p>
          <p>21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
        </footer>
      </div>
    </div>
  );
}
