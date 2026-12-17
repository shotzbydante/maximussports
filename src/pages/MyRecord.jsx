/**
 * My Record (/my-record): a person's own scoreboard.
 *
 * Built by /api/user/record from what they did here: the picks they saved
 * to their slip, graded at the line and price they saved, and the
 * recommended picks they opened, graded at the line they saw. The last 30
 * days, every sport. Free and Pro see the same page.
 *
 * Events: my_record_viewed { slip_graded, looked_graded, empty };
 * my_record_clicked { cta }.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOptionalAuth } from '../context/AuthContext';
import { getAuthHeaders } from '../lib/authHeaders';
import { track } from '../analytics/index';
import { SPORT_LABEL, fmtPrice } from '../features/slip/slipFormat';
import s from './MyRecord.module.css';

const PICKS_PAGES = [['NFL', '/nfl/insights'], ['NBA', '/nba/insights'], ['College hoops', '/ncaam/insights']];
const SHOW_LOOKED = 8;
const STATUS = { won: 'Won', lost: 'Lost', push: 'Push', pending: 'Pending' };

function recordText(t = {}) {
  const base = `${t.won || 0}-${t.lost || 0}`;
  return t.push ? `${base}-${t.push}` : base;
}

function unitsLabel(u) {
  if (u == null) return '—';
  const r = Math.round(u * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}u`;
}

const graded = (t = {}) => (t.won || 0) + (t.lost || 0) + (t.push || 0);

function Logo({ src }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return <img className={s.logo} src={src} alt="" aria-hidden="true" width={16} height={16} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}

/** "[logo] SAS at [logo] CLE": every team name with its logo. */
function Matchup({ it }) {
  if (!it.away || !it.home) return null;
  return (
    <span className={s.matchup}>
      <Logo src={it.awayLogo} />{it.away} at <Logo src={it.homeLogo} />{it.home}
    </span>
  );
}

function scoreLine(it) {
  if (!it.score) return null;
  return `Final ${it.score.away}-${it.score.home}`;
}

function Row({ it, slip }) {
  const price = slip ? fmtPrice(it.price) : null;
  const score = scoreLine(it);
  return (
    <li className={s.row}>
      <span className={`${s.status} ${s[it.status] || ''}`}>{STATUS[it.status] || it.status}</span>
      <span className={s.rowMain}>
        <b className={s.label}>{it.label}{price && <span className={s.price}> {price}</span>}</b>
        <small className={s.facts}>
          <span className={s.sport}>{SPORT_LABEL[it.sport] || it.sport}</span>
          {it.away && it.home && <> · <Matchup it={it} /></>}
          {score && <> · <span className={s.matchup}>{score}</span></>}
        </small>
      </span>
      {slip && (
        <span className={s.rowSide}>
          {it.units != null && <b className={it.units > 0 ? s.up : it.units < 0 ? s.down : ''}>{unitsLabel(it.units)}</b>}
          {it.beatClose === true && <small className={s.close}>Beat close</small>}
        </span>
      )}
    </li>
  );
}

function Tile({ label, value, note, tone }) {
  return (
    <div className={s.tile}>
      <span className={s.tileLabel}>{label}</span>
      <b className={`${s.tileValue} ${tone ? s[tone] : ''}`}>{value}</b>
      {note && <small className={s.tileNote}>{note}</small>}
    </div>
  );
}

function MyRecordView({ record }) {
  const [allLooked, setAllLooked] = useState(false);
  const { slip, looked, bySport, windowDays } = record;
  const sports = Object.entries(bySport || {});
  const lookedShown = allLooked ? looked.items : looked.items.slice(0, SHOW_LOOKED);

  if (record.empty) {
    return (
      <section className={s.empty}>
        <p className={s.emptyTitle}>Nothing to grade yet</p>
        <p>Open a pick or tap “Add to slip” on any board. Each one you save or open is graded here after the game, at the line you had.</p>
        <p className={s.links}>{PICKS_PAGES.map(([l, to]) => <Link key={to} to={to} onClick={() => track('my_record_clicked', { cta: `picks_${l}` })}>{l} picks</Link>)}</p>
      </section>
    );
  }

  return (
    <>
      <section className={s.board} aria-label="Your scoreboard">
        <Tile label="Your slip" value={graded(slip.tally) ? recordText(slip.tally) : '—'} note={slip.tally.pending ? `${slip.tally.pending} pending` : 'Won-lost'} />
        <Tile label="Units" value={unitsLabel(slip.units)} note={slip.pricedCount ? 'At your saved prices' : 'Save a priced pick'} tone={slip.units > 0 ? 'up' : slip.units < 0 ? 'down' : null} />
        <Tile label="Beat the close" value={slip.beatClose ? `${slip.beatClose.beat} of ${slip.beatClose.of}` : '—'} note="Your number vs the closing line" />
        <Tile label="Picks you opened" value={graded(looked.tally) ? recordText(looked.tally) : '—'} note={looked.tally.pending ? `${looked.tally.pending} pending` : 'Recommended picks'} />
      </section>

      {sports.length > 1 && (
        <p className={s.bySport}>
          {sports.map(([sport, b]) => (
            <span key={sport}><b>{SPORT_LABEL[sport] || sport}</b> {recordText({ won: b.slip.won + b.looked.won, lost: b.slip.lost + b.looked.lost, push: b.slip.push + b.looked.push })}</span>
          ))}
        </p>
      )}

      <section className={s.section}>
        <h2 className={s.h2}>Your slip <span>{slip.items.length}</span></h2>
        {slip.items.length ? (
          <ul className={s.list}>{slip.items.map((it) => <Row key={`${it.sport}:${it.pick_key}`} it={it} slip />)}</ul>
        ) : (
          <p className={s.none}>No saved picks in the last {windowDays} days. Tap “Add to slip” on any pick to track it here.</p>
        )}
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>Picks you opened <span>{looked.items.length}</span></h2>
        {looked.items.length ? (
          <>
            <ul className={s.list}>{lookedShown.map((it) => <Row key={`${it.sport}:${it.pick_key}`} it={it} />)}</ul>
            {!allLooked && looked.items.length > SHOW_LOOKED && (
              <button type="button" className={s.more} onClick={() => { setAllLooked(true); track('my_record_clicked', { cta: 'show_all_opened' }); }}>
                Show all {looked.items.length}
              </button>
            )}
          </>
        ) : (
          <p className={s.none}>None in the last {windowDays} days.</p>
        )}
      </section>

      <p className={s.fine}>
        These are the picks you saved or opened on Maximus, not bets you placed. Each is graded at the line you had;
        units are one unit at your saved price. Maximus’s own picks are on <Link to="/record">the public record</Link>.
      </p>
    </>
  );
}

export default function MyRecord() {
  const { user, loading } = useOptionalAuth();
  const [state, setState] = useState({ status: 'idle', record: null, error: '' });

  useEffect(() => {
    const prev = document.title;
    document.title = 'My record | Maximus Sports';
    return () => { document.title = prev; };
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let off = false;
    (async () => {
      setState({ status: 'loading', record: null, error: '' });
      try {
        const res = await fetch('/api/user/record', { headers: await getAuthHeaders() });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || 'Your record is unavailable right now.');
        if (off) return;
        setState({ status: 'ready', record: data.record, error: '' });
        track('my_record_viewed', { slip_graded: graded(data.record.slip.tally), looked_graded: graded(data.record.looked.tally), empty: !!data.record.empty });
      } catch (e) {
        if (!off) setState({ status: 'error', record: null, error: e.message });
      }
    })();
    return () => { off = true; };
  }, [user]);

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Tracking</p>
        <h1 className={s.title}>My record</h1>
        <p className={s.sub}>Every pick you saved or opened, graded after the game. Last 30 days, every sport.</p>
      </header>

      {!user && !loading && (
        <section className={s.empty}>
          <p className={s.emptyTitle}>Your own scoreboard, free</p>
          <p>Create a free account and every pick you save or open is graded here, with units at your price and how your number did against the close.</p>
          <p className={s.links}>
            <Link className={s.cta} to="/settings?next=%2Fmy-record" onClick={() => track('my_record_clicked', { cta: 'signup' })}>Start free</Link>
          </p>
        </section>
      )}
      {user && state.status === 'loading' && <p className={s.none}>Grading your picks…</p>}
      {user && state.status === 'error' && <p className={s.error} role="alert">{state.error}</p>}
      {user && state.status === 'ready' && <MyRecordView record={state.record} />}
    </div>
  );
}
