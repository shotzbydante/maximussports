/**
 * YourBookLine — one line under a pick: the pick at the reader's own
 * sportsbook, and the best number for it anywhere.
 *
 * Pro: "At FanDuel: +3.5 (-108). Best: +4 (-110) at DraftKings." With no
 *   book saved, the best number and a link to set one.
 * Free account: one line saying what Pro shows here, and a checkout button.
 * Guest: nothing (there is no account to upgrade yet).
 *
 * Only for a game that has not started, and only when the feed has prices
 * from at least two books for this side (otherwise there is nothing to shop).
 * Data comes from the books the board already ships with each game.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks/usePlan';
import { myBook } from '../../features/account/sportsbook';
import { priceForReader, writeQuote } from '../../features/picks/bookPrice';
import { startProCheckout, PRO_PRICE_TEXT } from '../../features/account/upgrade';
import { track } from '../../analytics/index';
import s from './YourBookLine.module.css';

export default function YourBookLine({ pick, books, sport, surface, rank }) {
  const { user } = useAuth();
  const { planTier } = usePlan();
  const book = myBook(user);
  const [now] = useState(() => Date.now());
  const started = Date.parse(pick?.matchup?.startTime || '') <= now;
  const r = useMemo(
    () => priceForReader(pick, books, { key: book?.key, titles: book?.titles || [] }),
    [pick, books, book?.key, book?.titles],
  );
  const mode = !user || started || r.books < 2 ? null : planTier === 'pro' ? 'pro' : planTier === 'free' ? 'free' : null;

  const seen = useRef(false);
  useEffect(() => {
    if (!mode || seen.current) return;
    seen.current = true;
    track(mode === 'pro' ? 'your_book_shown' : 'pro_nudge_shown', {
      sport, surface: 'your_book', page: surface, rank, has_book: !!book, mine_is_best: r.mineIsBest,
    });
  }, [mode, sport, surface, rank, book, r.mineIsBest]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!mode) return null;

  if (mode === 'free') {
    async function go() {
      if (busy) return;
      setBusy(true);
      setError('');
      const out = await startProCheckout({ placement: 'your_book', userId: user?.id });
      if (!out.ok) { setBusy(false); setError(out.message); }
    }
    return (
      <div className={`${s.line} ${s.free}`}>
        <p><b>Pro prices this pick at your sportsbook</b> and finds the best number across {r.books} books.</p>
        <button type="button" className={s.btn} onClick={go} disabled={busy}>
          {busy ? 'Opening checkout…' : `Try Pro, ${PRO_PRICE_TEXT}`}
        </button>
        {error && <p className={s.error} role="alert">{error}</p>}
      </div>
    );
  }

  const best = r.best ? `${writeQuote(pick, r.best)} at ${r.best.book}` : '';
  return (
    <div className={s.line}>
      {book && r.mine && (
        <p>
          <b>At {book.name}: {writeQuote(pick, r.mine)}.</b>{' '}
          {r.mineIsBest ? `That is the best number across ${r.books} books.` : `Best: ${best}.`}
        </p>
      )}
      {book && !r.mine && (
        <p><b>{book.name} has no price on this in our feed.</b> Best across {r.books} books: {best}.</p>
      )}
      {!book && (
        <p>
          <b>Best number across {r.books} books: {best}.</b>{' '}
          <Link to="/settings#sportsbook" className={s.link}>Set your sportsbook</Link> to see yours here.
        </p>
      )}
    </div>
  );
}
