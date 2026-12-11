/**
 * TrackRecordStrip — one line of proof above a sport's picks board
 * (/nfl/insights, /nba/insights, /ncaam/insights): "Last 7 days · 18-11 on
 * recommended spreads · +5.3u".
 *
 * Ad visitors land here on a phone, and every line above the first pick
 * costs a pick on the first screen, so a guest gets the line alone (the
 * sign-up wall is just below). A signed-in free account gets the Pro ask
 * beside it, because the record is the reason to want picks the minute
 * they lock. A Pro account sees the line only.
 *
 * Hidden when a link already opens a "Called that" card (?called=), and
 * when the sport has no winning market in the last 30 days
 * (api/_lib/trackRecord.js).
 *
 * Events: track_record_viewed { surface: 'strip', sport, days, record };
 * track_record_clicked { surface: 'strip', sport, cta }; the Pro button's
 * upgrade_clicked carries placement track_record_<sport>.
 */
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks/usePlan';
import { track } from '../../analytics/index';
import { startProCheckout, PRO_PRICE_TEXT } from '../../features/account/upgrade';
import { fetchTrackRecord, unitsText, windowText } from './trackRecordApi';
import s from './TrackRecordStrip.module.css';

export default function TrackRecordStrip({ sport, recordHref = '#record' }) {
  const [params] = useSearchParams();
  const called = !!params.get('called');
  const { user, loading: authLoading } = useAuth();
  const { isPro, isLoading: planLoading } = usePlan();
  const [card, setCard] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seen = useRef(false);

  useEffect(() => {
    if (called) return undefined;
    let off = false;
    fetchTrackRecord().then((d) => { if (!off) setCard((d?.sports || []).find((x) => x.sport === sport) || null); });
    return () => { off = true; };
  }, [sport, called]);

  const showPro = !!user && !authLoading && !planLoading && !isPro;

  useEffect(() => {
    if (!card || seen.current || authLoading) return;
    seen.current = true;
    track('track_record_viewed', { surface: 'strip', sport, days: card.days, record: card.stats[0]?.record, signed_in: !!user, pro_ask: showPro });
  }, [card, sport, user, authLoading, showPro]);

  if (called || !card || !card.stats.length) return null;
  const [lead, next] = card.stats;

  async function upgrade() {
    if (busy) return;
    track('track_record_clicked', { surface: 'strip', sport, cta: 'go_pro' });
    setBusy(true);
    setError('');
    const r = await startProCheckout({ placement: `track_record_${sport}`, userId: user?.id });
    if (!r.ok) { setBusy(false); setError(r.message); }
  }

  return (
    <aside className={s.strip} aria-label={`${card.label} record, ${windowText(card.days).toLowerCase()}`}>
      <p className={s.line}>
        <span className={s.badge}>Called it</span>
        <span className={s.when}>{windowText(card.days)}</span>
        <span><b className={s.rec}>{lead.record}</b> on {lead.label} <b className={s.up}>{unitsText(lead.units)}</b></span>
        {next && <span className={s.next}><b className={s.rec}>{next.record}</b> on {next.label}</span>}
        <a href={recordHref} className={s.link} onClick={() => track('track_record_clicked', { surface: 'strip', sport, cta: 'record' })}>Full record, losses too</a>
      </p>
      {showPro && (
        <div className={s.pro}>
          <p className={s.proText}><b>Get the next one the minute it locks.</b> Pro emails each pick with its price and book, before the line moves.</p>
          <button type="button" className={s.proBtn} onClick={upgrade} disabled={busy}>
            {busy ? 'Opening checkout…' : `Go Pro, ${PRO_PRICE_TEXT}`}
          </button>
          {error && <p className={s.err} role="alert">{error}</p>}
        </div>
      )}
    </aside>
  );
}
