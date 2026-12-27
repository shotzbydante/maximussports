/**
 * WelcomeProCard: a quiet Pro offer on the sign-up finish screen.
 *
 * In December 2026, 7 of the 10 people who tapped Go Pro did it within 45
 * minutes of creating their account, most within 2 to 5. The finish screen
 * is that moment, so it carries one small card: the best recent record we
 * can show, what Pro adds, the price, and a button that opens Stripe.
 *
 * Events: welcome_pro_viewed { sport, record, source } once it is drawn;
 * checkout via startProCheckout with placement 'welcome' (Settings) or
 * 'welcome_inline' (WelcomeProSheet, after an inline sign-up). Any other
 * `source` (e.g. 'max_heat') is used as the placement as it is.
 */
import { useEffect, useState } from 'react';
import { track } from '../../analytics/index';
import { startProCheckout, PRO_PRICE_TEXT } from '../../features/account/upgrade';
import { fetchTrackRecord, unitsText, windowText } from '../trackRecord/trackRecordApi';
import s from './WelcomeProCard.module.css';

/** The sport they picked first, if it has a record; else the first sport that does. */
function pickRecord(sports = [], prefer) {
  const ok = sports.filter((x) => x?.stats?.[0]);
  return ok.find((x) => x.sport === prefer) || ok[0] || null;
}

export default function WelcomeProCard({ userId, sport, source = 'settings' }) {
  const [rec, setRec] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let off = false;
    fetchTrackRecord()
      .then((d) => { if (!off) setRec(pickRecord(d?.sports, sport)); })
      .catch(() => { if (!off) setRec(null); });
    return () => { off = true; };
  }, [sport]);

  const lead = rec?.stats?.[0];
  useEffect(() => {
    if (rec === undefined) return;
    track('welcome_pro_viewed', { sport: rec?.sport || null, record: lead?.record || null, source });
  // Once, when the record has loaded (or failed).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec === undefined]);

  const go = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    const out = await startProCheckout({ placement: { inline: 'welcome_inline', settings: 'welcome' }[source] || source, userId });
    if (!out.ok) { setBusy(false); setErr(out.message); }
  };

  return (
    <aside className={s.card} aria-label="Maximus Pro">
      <div className={s.top}>
        <span className={s.pill}>PRO</span>
        {lead && (
          <span className={s.rec}>
            <b>{lead.record}</b> <b className={s.units}>{unitsText(lead.units)}</b> on {lead.label}
            <span className={s.when}> · {windowText(rec.days).toLowerCase()}</span>
          </span>
        )}
      </div>
      <p className={s.line}>The picks stay free. Pro watches for you: each NFL pick emailed the minute it locks, priced at your sportsbook, and every team you follow.</p>
      <div className={s.row}>
        <span className={s.price}>{PRO_PRICE_TEXT} · cancel any time</span>
        <button type="button" className={s.btn} onClick={go} disabled={busy} aria-busy={busy || undefined}>
          {busy ? 'Opening…' : 'Go Pro'}
        </button>
      </div>
      {err && <p className={s.err} role="alert">{err}</p>}
    </aside>
  );
}
