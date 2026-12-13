import { Link, useLocation } from 'react-router-dom';
import { useSlip } from '../../features/slip/useSlip';
import { track } from '../../analytics/index';
import s from './slip.module.css';

/** A small count that follows the reader between sports once the slip has a pick. */
export default function SlipPill() {
  const { count } = useSlip();
  const { pathname } = useLocation();
  if (count === 0 || pathname.startsWith('/slip')) return null;
  return (
    <Link to="/slip" className={s.pill} onClick={() => track('slip_opened', { from: pathname, slip_size: count })}>
      <span className={s.pillCount}>{count}</span>
      My bet slip
    </Link>
  );
}
