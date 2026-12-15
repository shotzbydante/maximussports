/**
 * NCAAM game matchup — one game: the score or the line, our calls on it,
 * how the two teams rate against each other, and every sportsbook's price.
 *
 * Reached as /ncaam/games/<game id> from the game cards. The older
 * /ncaam/games/<team>-vs-<team>-prediction links still work: when that game
 * is on today's board this page shows it, otherwise the original preview
 * page is shown.
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SEOHead from '../../components/seo/SEOHead';
import NcaamGameCard from '../../components/ncaam/NcaamGameCard';
import NcaamPickCard from '../../components/ncaam/NcaamPickCard';
import { NcaamLogo } from '../../components/ncaam/NcaamTeamTag';
import AskChips from '../../components/ask/AskChips';
import GameReport from '../../components/game/GameReport';
import { fetchNcaamAllGames, fetchNcaamPicks } from '../../api/ncaam';
import { byConviction, isRecommended } from '../../features/ncaam/picks/pickHelpers';
import { fmtLine, fmtOdds, rankedName, stampShort } from '../../components/ncaam/ncaamFormat';
import { parseMatchupSlug } from '../../utils/matchupSlug';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks/usePlan';
import { startProCheckout, PRO_PRICE_TEXT } from '../../features/account/upgrade';
import { track } from '../../analytics/index';
import s from '../../components/nfl/nfl.module.css';
import h from '../../components/nfl/home/home.module.css';

const LegacyMatchup = lazy(() => import('../GameMatchup'));

const signed = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}`);

function Ratings({ detail }) {
  const { ratings: r, projection: p, market: m, awayTeam: away, homeTeam: home, neutralSite } = detail;
  if (!r?.away && !r?.home) return null;
  const row = (t, x) => (
    <tr key={t.slug}>
      <td><span className={s.teamCell}><NcaamLogo src={t.logo} size={18} /><span>{rankedName(t)}</span></span></td>
      <td className={`${s.right} ${s.num}`}>{x ? signed(x.rating) : '—'}</td>
      <td className={`${s.right} ${s.num}`}>{x ? `No. ${x.rank}` : '—'}</td>
      <td className={`${s.right} ${s.num} ${s.hideSm}`}>{x ? `${signed(x.off)} (No. ${x.offRank})` : '—'}</td>
      <td className={`${s.right} ${s.num} ${s.hideSm}`}>{x ? `${signed(x.def)} (No. ${x.defRank})` : '—'}</td>
      <td className={`${s.right} ${s.num}`}>{x?.games ?? '—'}</td>
    </tr>
  );
  const fav = p ? (p.margin >= 0 ? home : away) : null;
  return (
    <section className={s.section} aria-label="Maximus ratings">
      <div className={s.sectionHead}>
        <div>
          <h2 className={s.sectionTitle}>Maximus ratings</h2>
          <p className={s.sectionSub}>
            Points better than an average Division I team on a neutral floor, from this season’s scores, adjusted
            for opponents{r.teams ? ` (${r.teams} teams rated)` : ''}. Injuries and lineups are not in it; the report is above.
          </p>
        </div>
      </div>
      <div className={`${s.card} ${s.cardFlush}`}>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Team</th>
                <th className={s.right}>Rating</th>
                <th className={s.right}>Rank</th>
                <th className={`${s.right} ${s.hideSm}`}>Scoring</th>
                <th className={`${s.right} ${s.hideSm}`}>Points allowed</th>
                <th className={s.right}>Games</th>
              </tr>
            </thead>
            <tbody>{row(away, r.away)}{row(home, r.home)}</tbody>
          </table>
        </div>
      </div>
      {p ? (
        <p className={s.note}>
          The ratings make it {fav.name} by {Math.abs(p.margin)}{neutralSite ? ' on a neutral floor' : ''}, {p.awayPoints} to {p.homePoints},
          a total of {p.total}.{m?.spreadHome != null ? ` The market has ${home.name} ${fmtLine(m.spreadHome)}${m.total != null ? ` and a total of ${m.total}` : ''}.` : ''}
          {' '}Where the two disagree, the ratings’ side is our lean, not a recommended bet.
        </p>
      ) : (
        <p className={s.note}>One of these teams has played too few games this season for a projection.</p>
      )}
    </section>
  );
}

/** Shopping every book is part of Pro, here as in Ask Maximus. A free account sees what it would get. */
function PricesOffer({ books }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upgrade = async () => {
    setBusy(true);
    setError('');
    track('ncaam_prices_upgrade_clicked', { sport: 'ncaam', surface: 'ncaam_game_page' });
    const result = await startProCheckout({ placement: 'ncaam_game_prices', userId: user?.id });
    if (!result.ok) { setBusy(false); setError(result.message); }
  };
  return (
    <section className={s.section} aria-label="Prices by sportsbook">
      <div className={s.sectionHead}>
        <div>
          <h2 className={s.sectionTitle}>Prices by sportsbook</h2>
          <p className={s.sectionSub}>
            {books} books have this game. Pro puts every book’s spread, total and moneyline side by side, so you can take the best number.
          </p>
        </div>
      </div>
      {error && <p className={s.note} role="alert">{error}</p>}
      <p><button type="button" className={`${s.sortBtn} ${s.sortBtnActive}`} onClick={upgrade} disabled={busy}>{busy ? 'Opening checkout…' : `Go Pro, ${PRO_PRICE_TEXT}`}</button></p>
    </section>
  );
}

function Prices({ detail }) {
  const { planTier } = usePlan();
  const books = detail.books || [];
  if (books.length === 0 || !planTier) return null;
  if (planTier !== 'pro') return <PricesOffer books={books.length} />;
  const { awayTeam: away, homeTeam: home } = detail;
  const price = (v) => (v == null ? '' : ` (${fmtOdds(v)})`);
  const newest = books.map((b) => b.lastUpdate).filter(Boolean).sort().pop();
  return (
    <section className={s.section} aria-label="Prices by sportsbook">
      <div className={s.sectionHead}>
        <div>
          <h2 className={s.sectionTitle}>Prices by sportsbook</h2>
          <p className={s.sectionSub}>{books.length} books{newest ? `, updated ${stampShort(newest)}` : ''}. Half a point is worth shopping for.</p>
        </div>
      </div>
      <div className={`${s.card} ${s.cardFlush}`}>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Book</th>
                <th className={s.right}>{away.name}</th>
                <th className={s.right}>{home.name}</th>
                <th className={s.right}>Total</th>
                <th className={`${s.right} ${s.hideSm}`}>To win</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.key}>
                  <td>{b.title}</td>
                  <td className={`${s.right} ${s.num}`}>{b.spread ? `${fmtLine(-b.spread.homeLine)}${price(b.spread.awayPrice)}` : '—'}</td>
                  <td className={`${s.right} ${s.num}`}>{b.spread ? `${fmtLine(b.spread.homeLine)}${price(b.spread.homePrice)}` : '—'}</td>
                  <td className={`${s.right} ${s.num}`}>{b.total ? b.total.line : '—'}</td>
                  <td className={`${s.right} ${s.num} ${s.hideSm}`}>{b.h2h ? `${fmtOdds(b.h2h.away)} / ${fmtOdds(b.h2h.home)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default function NcaamGameMatchup() {
  const { matchupSlug = '' } = useParams();
  const byId = /^\d+$/.test(matchupSlug);
  const legacy = byId ? null : parseMatchupSlug(matchupSlug);
  const [state, setState] = useState(undefined);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchNcaamAllGames(), fetchNcaamPicks()]).then(([slate, board]) => {
      if (cancelled) return;
      const pair = legacy ? new Set([legacy.homeSlug, legacy.awaySlug]) : null;
      const match = (awaySlug, homeSlug, id) => (byId ? String(id) === matchupSlug : pair.has(awaySlug) && pair.has(homeSlug));
      const game = (slate?.games || []).find((g) => match(g.teams.away.slug, g.teams.home.slug, g.gameId)) || null;
      const detail = (board?.byGame || []).find((g) => match(g.awayTeam.slug, g.homeTeam.slug, g.gameId)) || null;
      setState({ game, detail, asOf: board?.oddsAsOf || board?.generatedAt || null });
    });
    return () => { cancelled = true; };
  }, [matchupSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === undefined) return <div className={s.page}><div className={s.skeleton} aria-busy="true" /></div>;
  const { game, detail, asOf } = state;

  if (!game && !detail) {
    // An older team-vs-team link for a game that is not on today's board: the original preview page.
    if (legacy) return <Suspense fallback={null}><LegacyMatchup /></Suspense>;
    return (
      <div className={s.page}>
        <div className={s.empty}>
          <span className={s.emptyTitle}>Game not found</span>
          This game is not on today’s board. <Link to="/ncaam/games">Back to games</Link>
        </div>
      </div>
    );
  }

  const away = game?.teams.away || detail.awayTeam;
  const home = game?.teams.home || detail.homeTeam;
  const neutral = !!(game?.venue?.neutralSite || detail?.neutralSite);
  const title = `${away.name} ${neutral ? 'vs' : 'at'} ${home.name}`;
  const calls = Object.values(detail?.picks || {}).filter(Boolean).sort(byConviction);
  const status = game?.status || 'upcoming';
  const questions = status === 'live'
    ? [`How is ${title} going?`, `How are your picks on ${title} doing?`]
    : status === 'final'
      ? [`How did your picks on ${title} do?`]
      : [`Who do you like in ${title}?`, `What is the total in ${title}, and which way do you lean?`];

  return (
    <div className={s.page}>
      <SEOHead
        title={`${rankedName(away)} ${neutral ? 'vs' : 'at'} ${rankedName(home)}: Odds, Prediction & Best Prices`}
        description={`${title}: the spread, total and moneyline at every sportsbook, the Maximus call on the game with its reason, and how the two teams rate.`}
        canonicalPath={`/ncaam/games/${matchupSlug}`}
      />
      <header className={s.pageHeader}>
        <span className={s.breadcrumb}><Link to="/ncaam/games">Games</Link> / Matchup</span>
        <div className={s.teamHero}>
          <div className={s.teamIdentity}>
            <NcaamLogo src={away.logo} size={48} />
            <NcaamLogo src={home.logo} size={48} />
            <div>
              <h1 className={s.pageTitle}>{title}</h1>
              <div className={s.metaLine}>
                {[away, home].map((t, i) => (
                  <span key={t.slug} className={i ? s.metaDot : undefined}>
                    {t.hasPage ? <Link to={`/ncaam/teams/${t.slug}`}>{t.fullName || t.name}</Link> : (t.fullName || t.name)}
                    {t.record ? ` (${t.record})` : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className={s.askRow}><AskChips sport="ncaam" items={questions} source="ncaam_game_page" detail={{ game_status: status }} /></div>
      </header>

      {game && <section className={s.section}><div className={s.gridGames}><NcaamGameCard game={game} showMatchupLink={false} /></div></section>}

      {calls.length > 0 && status === 'upcoming' && (
        <section className={s.section} aria-label="Our calls on this game">
          <div className={s.sectionHead}>
            <div>
              <h2 className={s.sectionTitle}>Our {calls.length === 1 ? 'call' : 'calls'} on this game</h2>
              <p className={s.sectionSub}>
                {calls.some(isRecommended)
                  ? 'A recommended pick is a number one sportsbook is hanging that wins more often than not, by the consensus of every book. A lean is the ratings’ side, at lower conviction.'
                  : 'No number here is likely enough to win to recommend. These are leans: the ratings’ side, at lower conviction, tracked and graded.'}
              </p>
            </div>
          </div>
          <div className={`${h.page} ${h.picks} ${calls.length === 1 ? h.picksOne : calls.length === 2 ? h.picksTwo : ''}`} style={{ padding: 0, gap: 12, maxWidth: 'none' }} role="list">
            {calls.map((p) => <NcaamPickCard key={p.id} pick={p} detail={detail} game={game} asOf={asOf} surface="ncaam_game_page" />)}
          </div>
        </section>
      )}

      {status !== 'final' && (
        <GameReport
          sport="ncaam"
          surface="ncaam_game_page"
          gameId={game?.gameId || detail?.gameId}
          away={{ slug: away.slug, name: away.name, logo: <NcaamLogo src={away.logo} size={22} /> }}
          home={{ slug: home.slug, name: home.name, logo: <NcaamLogo src={home.logo} size={22} /> }}
        />
      )}

      {detail && <Ratings detail={detail} />}
      {detail && status === 'upcoming' && <Prices detail={detail} />}

      {!detail && (
        <p className={s.note}>
          We write a call for games with a ranked team or a team we cover, and for any game where a sportsbook’s
          number is likely enough to win to recommend. This one has neither right now.
        </p>
      )}
      <p className={s.note}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
