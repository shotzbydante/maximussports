/**
 * LiveNumber — under a locked pick's call: the number a reader can bet right
 * now, and whether it is still a bet (features/picks/liveNumber.js).
 *
 * The call above it is the ticket we locked and grade. This line is what the
 * books are offering at this moment, which can be points away from it.
 */
import { liveNumberText } from '../../features/picks/liveNumber';
import s from './liveNumber.module.css';

export default function LiveNumber({ pick, live }) {
  const t = liveNumberText(pick, live);
  if (!t) return null;
  return (
    <div className={`${s.now} ${s[live.status] || ''}`} data-live-number={live.status}>
      <span className={s.tag}>{live.status === 'gone' ? 'Number gone' : live.status === 'smaller' ? 'Line moved' : 'Bet it now'}</span>
      <p><b>{t.head}</b> {t.body}</p>
    </div>
  );
}
