/**
 * /nfl/insights — NFL picks.
 *
 * Recommended picks first, then every game's markets, then the record.
 * Built from the same light pieces as the NFL home page; football is
 * graded by the week, so the scorecard is the NFL one.
 */

import HomePicks from '../../components/nfl/home/HomePicks';
import CalledPick from '../../components/nfl/CalledPick';
import NflSectionTabs from '../../components/nfl/home/NflSectionTabs';
import NflScorecardReport from '../../components/nfl/NflScorecardReport';
import { SectionHead } from '../../components/nfl/home/HomeParts';
import TrackRecordStrip from '../../components/trackRecord/TrackRecordStrip';
import SEOHead from '../../components/seo/SEOHead';
import FinishSetupNudge from '../../components/common/FinishSetupNudge';
import { useAuth } from '../../context/AuthContext';
import h from '../../components/nfl/home/home.module.css';

export default function NflPicks() {
  // Signed out, most readers arrive from an ad on a phone: every line above the first pick costs them a pick on the first screen,
  // so the guest gets one line on what this is, and the tour of the rest of the app waits below the picks (RouteGate).
  const { user } = useAuth();
  return (
    <div className={h.page}>
      <SEOHead
        title="NFL Odds Insights: Picks Against the Spread, Moneylines & Totals"
        description="NFL picks for every game this week across spreads, moneylines and totals, recommended only when the price beats the market, locked when published and graded against final scores and the closing line."
      />
      <header className={h.header}>
        <div>
          <h1 className={h.title}>NFL picks</h1>
          {user
            ? <p className={h.meta}>Recommended only when a book’s price beats the market.</p>
            : <p className={h.meta}>Every game, graded in public. <a href="#whats-inside" className={h.metaLink}>What else is here?</a></p>}
        </div>
      </header>
      <NflSectionTabs />
      <FinishSetupNudge />

      {/* A post about a pick that hit links here with ?called=<gameId>-<market>; that pick comes first. */}
      <CalledPick />
      {/* The recent record in one line; steps aside when ?called= opens CalledPick. */}
      <TrackRecordStrip sport="nfl" recordHref="#record" />

      <div id="this-week" className={h.anchor}>
        <HomePicks variant="full" />
      </div>

      <div id="record" className={h.anchor}>
        <NflScorecardReport />
      </div>

      <section className={h.section} aria-label="How NFL picks are made">
        <SectionHead title="How picks are made" />
        <div className={h.card}>
          <p className={h.prose}>
            The fair number for a game is the market’s own: every book’s line and price is converted to the
            margin or total it implies, and the middle of those is the consensus. A pick is recommended when one
            book is posting a line and price that beat that consensus by at least 1.5% of expected value, counting
            pushes and the extra weight of 3 and 7. The one thing allowed to move the fair number is strong wind,
            where unders have beaten the closing total 55% of the time since 2006. Since Dec 30, 2026 a wind under is
            recommended only while the total has not already dropped a point from its opening number; once it has,
            the market has priced the wind.
          </p>
          <p className={h.prose}>
            Maximus also rates every team from points and play-by-play efficiency, adjusts for who starts at
            quarterback and for other starters listed out, and projects each game. Over 5,671 games since 2006 those
            projections have not beaten the
            closing line, so they are shown as leans and graded, never recommended. A moneyline is judged on value
            alone, and is shown only when a book’s price pays more than the fair price. Schedule spots, coaching
            matchups and unit grades appear with their historical record against the spread.
          </p>
          <p className={h.prose}>
            A recommended pick is locked at its line, price and book the moment it is published. That ticket is
            what gets graded, in units and against the closing line. A quarterback in doubt or a stale price holds a
            game to tracking. Team and quarterback data: nflverse (CC BY 4.0).
          </p>
        </div>
      </section>

      <p className={h.fine}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
