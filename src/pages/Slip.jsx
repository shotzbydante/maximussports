import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSlip, toSlipRow } from '../features/slip/useSlip';
import { SPORT_LABEL, matchupText, priceText, startText, winChanceText, slipSummary, nowNote } from '../features/slip/slipFormat';
import { getSupabase } from '../lib/supabaseClient';
import { getAuthHeaders } from '../lib/authHeaders';
import { track } from '../analytics/index';
import s from './Slip.module.css';

const PICKS_PAGES = [['NFL', '/nfl/insights'], ['NBA', '/nba/insights'], ['College basketball', '/ncaam/insights']];

function Logo({ team }) {
  const [broken, setBroken] = useState(false);
  if (!team?.logo || broken) return null;
  return <img className={s.logo} src={team.logo} alt="" width={28} height={28} loading="lazy" onError={() => setBroken(true)} />;
}

function Item({ item, printing, onRemove }) {
  const price = priceText(item);
  const chance = winChanceText(item.win_chance);
  const start = startText(item.start_time);
  const reasoning = (item.reasoning || []).filter((r) => r?.text && r.text !== item.why);
  return (
    <article className={s.item}>
      <header className={s.itemHead}>
        <span className={s.sport}>{SPORT_LABEL[item.sport] || item.sport}</span>
        {!item.recommended && <span className={s.lean}>Lean, not a pick</span>}
        {start && <span className={s.when}>{start}</span>}
      </header>
      <div className={s.matchup}>
        <Logo team={item.away} />
        <span className={s.teams}>{matchupText(item)}</span>
        <Logo team={item.home} />
      </div>
      <div className={s.call}>
        <span className={s.callLabel}>{item.label}</span>
        {price && <span className={s.callPrice}>{price}</span>}
      </div>
      {(chance || item.conviction != null) && (
        <p className={s.facts}>
          {chance && <span><b>{chance}</b> win chance</span>}
          {item.conviction != null && <span><b>{item.conviction}</b> conviction</span>}
        </p>
      )}
      {nowNote(item) && <p className={s.why}><b>{nowNote(item)}</b></p>}
      {item.why && <p className={s.why}>{item.why}</p>}
      {reasoning.length > 0 && (
        <details className={s.more} open={printing || undefined}>
          <summary>The full reasoning</summary>
          <ul>
            {reasoning.map((r, i) => <li key={r.key || i}>{r.text}</li>)}
          </ul>
        </details>
      )}
      <button type="button" className={s.remove} onClick={onRemove} aria-label={`Remove ${item.label} from your slip`}>
        Remove
      </button>
    </article>
  );
}

export default function Slip() {
  const { user } = useAuth();
  const { items, remove, clear } = useSlip();
  const [printing, setPrinting] = useState(false);
  const [mail, setMail] = useState({ state: 'idle', message: '' });

  useEffect(() => {
    const prev = document.title;
    document.title = 'My bet slip | Maximus Sports';
    track('slip_viewed', { slip_size: items.length, slip_sports: new Set(items.map((i) => i.sport)).size });
    document.body.classList.add('mx-slip-page');
    const on = () => setPrinting(true);
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => {
      document.title = prev;
      document.body.classList.remove('mx-slip-page');
      window.removeEventListener('beforeprint', on);
      window.removeEventListener('afterprint', off);
    };
    // Once per visit to the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const print = () => {
    track('slip_printed', { slip_size: items.length });
    setPrinting(true);
    // Let the reasoning open before the print dialog reads the page.
    setTimeout(() => window.print(), 50);
  };

  const emailMe = async () => {
    setMail({ state: 'sending', message: '' });
    try {
      // The email is built from the saved slip, so save this device's copy first.
      await getSupabase()?.from('slip_items')
        .upsert(items.map((it) => toSlipRow(it, user.id)), { onConflict: 'user_id,sport,pick_key' });
      const res = await fetch('/api/slip/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'The email did not send. Try again in a minute.');
      track('slip_emailed', { slip_size: items.length, to: 'self' });
      setMail({ state: 'sent', message: `Sent to ${user.email}.` });
    } catch (e) {
      setMail({ state: 'error', message: e.message });
    }
  };

  const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());

  return (
    <div className={s.page} data-printing={printing || undefined}>
      <header className={s.head}>
        <img className={s.brand} src="/brand/logo-navy.png" alt="Maximus Sports" height={28} />
        <h1 className={s.title}>My bet slip</h1>
        <p className={s.sub}>{slipSummary(items)} <span className={s.date}>{today}</span></p>
        {user && <p className={s.sub}><Link to="/my-record" onClick={() => track('my_record_clicked', { cta: 'slip_header' })}>See how your saved picks did in My record</Link></p>}
      </header>

      {items.length === 0 ? (
        <section className={s.empty}>
          <p className={s.emptyTitle}>Your slip is empty</p>
          <p>Tap “Add to slip” on any pick, in any sport. Each one keeps its full reasoning, and you can print the slip or email it to yourself.</p>
          <p className={s.emptyLinks}>
            {PICKS_PAGES.map(([label, to]) => <Link key={to} to={to}>{label} picks</Link>)}
          </p>
        </section>
      ) : (
        <>
          <div className={s.actions}>
            <button type="button" className={s.primary} onClick={print}>Print</button>
            {user ? (
              <button type="button" className={s.secondary} onClick={emailMe} disabled={mail.state === 'sending'}>
                {mail.state === 'sending' ? 'Sending…' : 'Email it to me'}
              </button>
            ) : (
              <Link className={s.secondary} to="/settings" onClick={() => track('slip_email_signup_clicked', { slip_size: items.length })}>
                Create a free account to email it
              </Link>
            )}
            <button type="button" className={s.quiet} onClick={() => clear({ surface: 'slip_page' })}>Clear</button>
          </div>
          {mail.message && <p className={mail.state === 'error' ? s.mailError : s.mailOk} role="status">{mail.message}</p>}

          <section className={s.list} aria-label="Picks on your slip">
            {items.map((item) => (
              <Item
                key={`${item.sport}:${item.pick_key}`}
                item={item}
                printing={printing}
                onRemove={() => remove(item.sport, item.pick_key, { surface: 'slip_page' })}
              />
            ))}
          </section>

          <footer className={s.foot}>
            <p>Prices and lines are as they were when each pick was added. Check your sportsbook before you bet.</p>
            <p>Not betting advice. Sports intelligence for informational purposes only.</p>
            <p className={s.site}>maximussports.ai</p>
          </footer>
        </>
      )}
    </div>
  );
}
