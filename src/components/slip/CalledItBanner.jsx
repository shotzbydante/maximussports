import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOptionalAuth } from '../../context/AuthContext';
import { getSupabase } from '../../lib/supabaseClient';
import { track } from '../../analytics/index';
import { calledItLine } from '../../features/slip/slipFormat';
import s from './slip.module.css';

const PICKS_PATH = { nfl: '/nfl/insights', nba: '/nba/insights', ncaam: '/ncaam/insights', mlb: '/mlb/insights' };

/**
 * A slim, dismissible strip for a signed-in person whose viewed pick won.
 * Reads their newest unread `called_it` notification; closing it or following
 * it marks it read, so it shows once.
 * `bar` is the edge-to-edge version for the dark campaign pages.
 */
export default function CalledItBanner({ bar = false }) {
  const { user } = useOptionalAuth();
  const userId = user?.id ?? null;
  const [note, setNote] = useState(null);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !userId) return undefined;
    let cancelled = false;
    sb.from('notifications').select('id, data, created_at')
      .eq('user_id', userId).eq('type', 'called_it').eq('is_read', false)
      .order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => {
        const row = data?.[0];
        if (cancelled || !row || !calledItLine(row.data)) return;
        setNote(row);
        track('called_it_alert_shown', { hits: row.data.hits.length + (row.data.more || 0), sport: row.data.hits[0]?.sport });
      }, () => {});
    return () => { cancelled = true; };
  }, [userId]);

  if (!note) return null;
  const first = note.data.hits[0];
  const close = (action) => {
    track(action, { hits: note.data.hits.length + (note.data.more || 0), sport: first?.sport });
    getSupabase()?.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('type', 'called_it').eq('is_read', false).then(() => {}, () => {});
    setNote(null);
  };

  return (
    <div className={`${s.called} ${bar ? s.calledBar : ''}`} role="status">
      <span className={s.calledTag}>Called it</span>
      <span className={s.calledText}>{calledItLine(note.data)}</span>
      <Link to={PICKS_PATH[first?.sport] || '/'} className={s.calledLink} onClick={() => close('called_it_alert_clicked')}>
        Today’s picks
      </Link>
      <button type="button" className={s.calledClose} aria-label="Dismiss" onClick={() => close('called_it_alert_dismissed')}>×</button>
    </div>
  );
}
