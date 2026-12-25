/**
 * Box Office Special: a recurring picks page tied to a big movie release.
 * Each edition (src/features/boxOffice/editions.js) is one Instagram
 * carousel's picks, reskinned for the film.
 *
 *   /boxofficespecial          the newest edition
 *   /boxofficespecial/:slug    one edition (doomsday, li-sharp-al-gaib, ...)
 *   /doom                      Vol. 1, kept for the Doomsday ad
 *   /claus                     Vol. 3, the Christmas Day reel's address
 *
 * Built like /max-heat: the picks lead, each with its price, book and the
 * reasons from the slides, then one email ask (record, then Free vs Pro), the
 * rules the engines pick by, the public record, the other editions, and the
 * home page's tour for a signed-out visitor.
 *
 * Events (prefix from the edition: 'box_office', or 'doomsday' for Vol. 1):
 * <p>_viewed {edition, campaign, picks}, <p>_dwell {seconds}, <p>_pick_click
 * {n, sport, target}, <p>_email_shown, <p>_board_opened, box_office_edition_click
 * {from, to}. Email sign-ups carry the edition's placement.
 *
 * The locked top pick (Dec 17 2026): on Dec 15-16 the two editions had 91
 * visitors, 15 saw the email ask and none gave an email, because every pick
 * was already free. So a guest who arrives without a guest pass sees pick #1
 * locked: its number, role, tip time and teams, with the call, price and
 * reasons hidden behind "Unlock the top play free" and the email box. That
 * card is the page's one email ask (it replaces the email card under pick
 * #1); every other pick stays open. Sign-ups from it carry placement
 * <placement>_locked_pick (doomsday_locked_pick, box_office_locked_pick).
 * Events: <p>_lock_viewed {edition, n, sport} when half the card is on
 * screen, <p>_unlocked {edition, n, sport} when the email goes out and the
 * pick opens in place.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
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
import { CURRENT_EDITION, EDITIONS, ROLE_LABEL, editionBySlug } from '../features/boxOffice/editions';
import s from './BoxOfficeSpecial.module.css';

const DWELL_MARKS = [5, 15, 30, 60];
const GAME_HOURS = 3;

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const hereOf = (ed, path) => path || `/boxofficespecial/${ed.slug}`;
// Editions before Vol. 3 were college + NBA and do not name their boards.
const boardsOf = (ed) => ed.boards || 'college and NBA';
const mainBoard = (ed) => ed.email.board || { to: '/ncaam/insights', label: 'See every college game', sport: 'ncaam' };

function usePageMeasure(ed) {
  useEffect(() => {
    track(`${ed.events}_viewed`, { edition: ed.slug, campaign: ed.campaign, picks: ed.picks.length });
    let seen = 0;
    let next = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      seen += 1;
      if (seen >= DWELL_MARKS[next]) {
        track(`${ed.events}_dwell`, { edition: ed.slug, seconds: DWELL_MARKS[next] });
        next += 1;
        if (next >= DWELL_MARKS.length) clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [ed]);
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

function PickCard({ ed, pick, n, now, board }) {
  const state = stateOf(pick, now);
  const click = (target) => () => track(`${ed.events}_pick_click`, { edition: ed.slug, n, sport: pick.sport, target, role: pick.role, state });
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
      {pick.title && <p className={s.pickTitle}>{pick.title}</p>}
      <div className={s.pickMain}>
        <span className={s.logos} aria-hidden="true">
          <img src={pick.away.logo} alt="" width="44" height="44" loading="lazy" />
          <img src={pick.home.logo} alt="" width="44" height="44" loading="lazy" />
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
      {pick.gag && <p className={s.gag}>“{pick.gag}”</p>}
      <div className={s.cardFoot}>
        <AskChips items={pick.asks.slice(0, 1)} label="" source={`${ed.events}_pick`} sport={pick.sport} league={pick.sport} detail={{ n, edition: ed.slug }} />
        <Link className={s.boardLink} to={board} onClick={click('board')}>Full board →</Link>
      </div>
    </li>
  );
}

function EmailCard({ ed, here }) {
  const { user } = useAuth();
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit: onSubmit } = useEmailSignup({
    placement: ed.placement, sport: ed.email.sport, next: here,
    onSent: (value) => { grantGuestPass(value); setSentTo(value); },
  });
  const [hadPass] = useState(() => Boolean(readGuestPass()));
  const ref = useRef(null);
  const show = !user && (sentTo || !hadPass);

  useEffect(() => {
    if (!show || sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { track(`${ed.events}_email_shown`, { edition: ed.slug }); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [show, sentTo, ed]);

  if (!show) return null;

  if (sentTo) {
    return (
      <section className={s.email} role="status" id="get-the-picks" data-launcher-clear="">
        <h2 className={s.emailTitle}>You’re in. Every board is open.</h2>
        <p className={s.emailText}>Every {boardsOf(ed)} game, with the call and the reasons. Confirm your email from your inbox to keep it.</p>
        <Link className={s.submit} to={mainBoard(ed).to} onClick={() => track(`${ed.events}_board_opened`, { edition: ed.slug, sport: mainBoard(ed).sport })}>{mainBoard(ed).label}</Link>
        <ConfirmEmailBar email={sentTo} next={here} placement={ed.placement} />
      </section>
    );
  }
  return (
    <section className={s.email} ref={ref} id="get-the-picks" data-launcher-clear="">
      <p className={s.emailKicker}>Free · No password, no card</p>
      <h2 className={s.emailTitle}>{ed.email.title}</h2>
      <p className={s.emailText}>{ed.email.text}</p>
      <JoinProof sport={ed.email.sport} placement={ed.placement} part="proof" />
      <form className={s.form} onSubmit={onSubmit} noValidate>
        <label className={s.srOnly} htmlFor="box-office-email">Email address</label>
        <input
          id="box-office-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder="you@example.com" value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'box-office-email-error' : undefined}
          data-email-capture={ed.placement}
        />
        <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Sending…' : ed.email.button}</button>
        {error && <p className={s.error} id="box-office-email-error" role="alert">{error}</p>}
      </form>
      <JoinProof sport={ed.email.sport} placement={ed.placement} part="plans" />
      <p className={s.emailFoot}>The boards open right away; confirm from your inbox later. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
    </section>
  );
}

/**
 * Pick #1 for a guest with no guest pass: everything but the call. The email
 * box sits in the card; once the email goes out the real card takes its
 * place and the "you're in" note follows it.
 */
function LockedPick({ ed, pick, n, now, board, here }) {
  const placement = `${ed.placement}_locked_pick`;
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit: onSubmit } = useEmailSignup({
    placement, sport: pick.sport, next: here,
    onSent: (value) => {
      grantGuestPass(value);
      setSentTo(value);
      track(`${ed.events}_unlocked`, { edition: ed.slug, n, sport: pick.sport });
    },
  });
  const ref = useRef(null);

  useEffect(() => {
    if (sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        track(`${ed.events}_lock_viewed`, { edition: ed.slug, n, sport: pick.sport });
        track(`${ed.events}_email_shown`, { edition: ed.slug, variant: 'locked_pick' });
        io.disconnect();
      }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [sentTo, ed, n, pick.sport]);

  if (sentTo) {
    return (
      <>
        <PickCard ed={ed} pick={pick} n={n} now={now} board={board} />
        <li className={s.unlockedNote} role="status">
          <b>Unlocked.</b> Every {boardsOf(ed)} board is open too.
          <ConfirmEmailBar email={sentTo} next={here} placement={placement} />
        </li>
      </>
    );
  }

  const state = stateOf(pick, now);
  return (
    <li className={`${s.pick} ${s.locked}`} ref={ref} id="get-the-picks" data-launcher-clear="">
      <div className={s.pickTop}>
        <span className={s.num}>{n}</span>
        <span className={`${s.role} ${s[`role_${pick.role}`]}`}>{ROLE_LABEL[pick.role]}</span>
        <span className={s.status}>
          {state === 'upcoming' && <span className={s.when}>{tipText(pick.startTime)}{pick.network ? ` · ${pick.network}` : ''}</span>}
          {state === 'live' && <span className={s.live}><i /><b>In play</b></span>}
          {state === 'done' && <span className={s.when}>Final</span>}
        </span>
      </div>
      <div className={s.pickMain}>
        <span className={s.logos} aria-hidden="true">
          <img src={pick.away.logo} alt="" width="44" height="44" loading="lazy" />
          <img src={pick.home.logo} alt="" width="44" height="44" loading="lazy" />
        </span>
        <div className={s.pickText}>
          <p className={s.lockMatch}>{pick.away.name} at {pick.home.name}</p>
          <span className={s.lockBlur} aria-hidden="true"><i className={s.lockBarWide} /><i className={s.lockBarShort} /></span>
        </div>
      </div>
      <div className={s.lockWhy} aria-hidden="true"><i /><i /><i /></div>

      <div className={s.lockBox}>
        <p className={s.lockIcon} aria-hidden="true">🔒</p>
        <h3 className={s.lockTitle}>Unlock the top play free</h3>
        <p className={s.lockText}>Your email opens the call, the price and the reasons right here, plus every {boardsOf(ed)} board.</p>
        <form className={s.form} onSubmit={onSubmit} noValidate>
          <label className={s.srOnly} htmlFor="box-office-lock-email">Email address</label>
          <input
            id="box-office-lock-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
            placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'box-office-lock-error' : undefined}
            data-email-capture={placement}
          />
          <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Unlocking…' : 'Unlock the pick'}</button>
          {error && <p className={s.error} id="box-office-lock-error" role="alert">{error}</p>}
        </form>
        <JoinProof sport={pick.sport} placement={placement} part="proof" />
        <p className={s.emailFoot}>Free. No password, no card. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
      </div>
    </li>
  );
}

function OtherEditions({ ed }) {
  const others = EDITIONS.filter((e) => e.slug !== ed.slug);
  if (!others.length) return null;
  return (
    <section className={s.series} aria-labelledby="box-office-series">
      <p className={s.kicker}>The series</p>
      <h2 className={s.rulesTitle} id="box-office-series">More Box Office Specials</h2>
      <ul className={s.seriesList}>
        {others.map((o) => (
          <li key={o.slug}>
            <Link className={`${s.seriesCard} ${s[`seriesCard_${o.theme}`] || ''}`} to={`/boxofficespecial/${o.slug}`}
              onClick={() => track('box_office_edition_click', { from: ed.slug, to: o.slug })}>
              <img src={o.mascot.src} alt="" width="72" height="72" loading="lazy" />
              <span>
                <b>Vol. {o.vol} · {o.h1}</b>
                <small>{o.film} · {o.window} · {o.picks.length} picks</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One edition's page. `path` is the URL it is served at, for sign-up returns. */
export function BoxOfficeEdition({ ed, path }) {
  usePageMeasure(ed);
  const here = hereOf(ed, path);
  const signup = `/settings?next=${encodeURIComponent(here)}`;
  const { user, loading: authLoading } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const guest = !authLoading && !user;
  const groups = ed.sports.map((sp) => ({ ...sp, picks: ed.picks.filter((p) => p.sport === sp.sport) })).filter((g) => g.picks.length);
  const numberOf = new Map(groups.flatMap((g) => g.picks).map((p, i) => [p.id, i + 1]));
  // Lock pick #1 for a guest who arrived without a guest pass. Read once, so
  // the pick stays open (not re-locked) after they unlock it.
  const [arrivedWithPass] = useState(() => Boolean(readGuestPass()));
  const lockTop = guest && !arrivedWithPass;
  const topId = groups[0]?.picks[0]?.id;
  const card = (sp) => (p) => (lockTop && p.id === topId
    ? <LockedPick key={p.id} ed={ed} pick={p} n={numberOf.get(p.id)} now={now} board={sp.board} here={here} />
    : <PickCard key={p.id} ed={ed} pick={p} n={numberOf.get(p.id)} now={now} board={sp.board} />);

  return (
    <div className={`${s.page} ${s[`theme_${ed.theme}`] || ''}`}>
      <SEOHead title={ed.seoTitle} description={ed.seoDescription} />
      <div className={s.inner}>
        <p className={s.series_tag}>
          <span className={s.reel} aria-hidden="true">🎬</span> Box Office Special <b>Vol. {ed.vol}</b>
        </p>
        <header className={s.hero}>
          <img className={s.mascot} src={ed.mascot.src} alt="" width={ed.mascot.width} height={ed.mascot.height} />
          <div className={s.heroText}>
            <p className={s.kicker}>{ed.kicker}</p>
            <h1 className={s.h1}>
              <span className={s.h1Top}>{ed.h1}</span>
              <span className={s.h1Gold}>{ed.h1Sub}</span>
            </h1>
            <p className={s.sub}>{ed.sub}</p>
            <div className={s.tally}>
              {groups.map((sp) => (
                <span key={sp.sport} className={s.tallyItem}>
                  <img src={sp.logo} alt="" width="28" height="28" />
                  <b>{sp.picks.length}</b> {sp.short}
                </span>
              ))}
            </div>
          </div>
        </header>
        {ed.strip && <img className={s.strip} src={ed.strip.src} alt="" width={ed.strip.width} height={ed.strip.height} />}

        {groups.map((sp, i) => {
          const { picks } = sp;
          return (
            <section key={sp.sport} className={s.group} aria-labelledby={`bo-${sp.sport}`}>
              <div className={s.groupHead}>
                <span className={s.groupLogo}><img src={sp.logo} alt="" width="40" height="40" /></span>
                <h2 className={s.groupTitle} id={`bo-${sp.sport}`}>{sp.title}</h2>
              </div>
              {sp.note && <p className={s.legend}>{sp.note}</p>}
              <ol className={s.list} start={numberOf.get(picks[0].id)}>
                {picks.slice(0, i === 0 ? 1 : picks.length).map(card(sp))}
              </ol>
              {i === 0 && guest && !lockTop && <EmailCard ed={ed} here={here} />}
              {i === 0 && picks.length > 1 && (
                <ol className={s.list} start={numberOf.get(picks[1].id)}>
                  {picks.slice(1).map(card(sp))}
                </ol>
              )}
            </section>
          );
        })}

        <section className={s.rules} aria-labelledby="bo-rules">
          <p className={s.kicker}>{ed.rulesKicker}</p>
          <h2 className={s.rulesTitle} id="bo-rules">{ed.rulesTitle}</h2>
          <ol className={s.ruleList}>
            {ed.rules.map((r, i) => (
              <li key={r.title}><span className={s.ruleNum}>{i + 1}</span><div><b>{r.title}</b><p>{r.body}</p></div></li>
            ))}
          </ol>
          <div className={s.records}>
            {ed.record.map((r) => (
              <div key={r.sport} className={s.recordTile}>
                <span className={s.recordValue}>{r.value}</span>
                <span className={s.recordLabel}>{r.label}</span>
                <span className={s.recordSub}>{r.sub}</span>
              </div>
            ))}
          </div>
          <Link className={s.recordLink} to="/record">Every pick and every result, losses too →</Link>
          {ed.sign && <p className={s.signoff}>{ed.sign}</p>}
        </section>

        <TrackRecordShowcase signupTo={signup} btnClass={s.submit} />

        <OtherEditions ed={ed} />

        {!guest && (
          <section className={s.more}>
            <h2 className={s.moreTitle}>Ask about anything else on the board.</h2>
            <AskChips tone="dark" source={`${ed.events}_more`} label="" sport={mainBoard(ed).sport} league={mainBoard(ed).sport}
              items={ed.asks || ['What are your best college basketball bets today?', 'Which NBA total do you like most tonight?', 'What is your record this season?']} />
          </section>
        )}

        {guest && <PlatformTour page={ed.events === 'doomsday' ? 'doomsday' : 'box_office'} next={here} />}

        <footer className={s.foot}>
          <p>Prices are as locked. Lines move, so check before you bet. Every pick and every result is on <Link to="/record">the record</Link>.</p>
          <p>21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
        </footer>
      </div>
    </div>
  );
}

/** /boxofficespecial and /boxofficespecial/:slug. */
export default function BoxOfficeSpecial() {
  const { slug } = useParams();
  if (!slug) return <BoxOfficeEdition key={CURRENT_EDITION.slug} ed={CURRENT_EDITION} path="/boxofficespecial" />;
  const ed = editionBySlug(slug);
  if (!ed) return <Navigate to="/boxofficespecial" replace />;
  return <BoxOfficeEdition key={ed.slug} ed={ed} />;
}

/** /claus: Vol. 3 at the address the Christmas reel points to. */
export function ClausEdition() {
  return <BoxOfficeEdition ed={editionBySlug('maximus-claus')} path="/claus" />;
}

/** /doom: Vol. 1 at the address its ad points to. */
export function DoomsdayEdition() {
  return <BoxOfficeEdition ed={editionBySlug('doomsday')} path="/doom" />;
}
