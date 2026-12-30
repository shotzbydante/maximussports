/**
 * /ncaam/insights — college basketball picks.
 *
 * Maximus's picks first, then a call on every featured game four ways, then
 * the record, then how picks are made. Laid out like the NFL picks page.
 */

import NcaamPicksSection from '../../components/ncaam/NcaamPicks';
import NcaamCalledNight from '../../components/ncaam/NcaamCalledNight';
import NcaamSectionTabs from '../../components/ncaam/NcaamSectionTabs';
import NcaamScorecard from '../../components/ncaam/NcaamScorecard';
import { SectionHead } from '../../components/nfl/home/HomeParts';
import TrackRecordStrip from '../../components/trackRecord/TrackRecordStrip';
import SEOHead, { buildOgImageUrl } from '../../components/seo/SEOHead';
import h from '../../components/nfl/home/home.module.css';

export default function NcaamPicks() {
  return (
    <div className={h.page}>
      <SEOHead
        title="College Basketball Picks Today: Against the Spread, Moneylines & Totals"
        description="College basketball picks for today across spreads, moneylines and totals, each with its price, its sportsbook and the reason behind it, plus a lean on every ranked game and a public graded record."
        canonicalPath="/ncaam/insights"
        ogImage={buildOgImageUrl({ title: 'College Basketball Picks', subtitle: 'Each with its price, book and reason', type: 'Odds Insight' })}
      />
      <header className={h.header}>
        <div>
          <h1 className={h.title}>College basketball picks</h1>
          <p className={h.meta}>Each call with its price, its book and its reason.</p>
        </div>
      </header>
      <NcaamSectionTabs />

      {/* A "Called that" recap links here with ?called=<YYYY-MM-DD>; that night's receipts come first. */}
      <NcaamCalledNight />
      {/* The recent record in one line; steps aside when ?called= opens the night above. */}
      <TrackRecordStrip sport="ncaam" recordHref="#record" />

      <div id="today" className={h.anchor}>
        <NcaamPicksSection variant="full" />
      </div>

      <div id="record" className={h.anchor}>
        <NcaamScorecard />
      </div>

      <section className={h.section} aria-label="How college basketball picks are made">
        <SectionHead title="How picks are made" />
        <div className={h.card}>
          <p className={h.prose}>
            Picks are ranked by how likely they are to win, not by which book pays the most. The best estimate of
            how a game ends is the market’s own: every sportsbook’s spread and total, with the vig removed, and the
            middle of them is the consensus. When one book hangs a better number than that consensus, the ticket at
            that number wins more often than not. A spread or a total is recommended when it is at least a point
            and a half better than the consensus and worth its own price, and the size of that gap sets the level:
            two points or more is a Top Play. The win chance comes from how far results have landed from the
            closing line in 72,000 games. The number has to be fresh, within ten minutes of the
            newest line on the board, and a number two or more points off needs a second book close to it, so a
            line a book forgot to move is not mistaken for value. That is why each pick names its book and its
            number. Moneylines are never recommended: a better price on the
            same team does not make it likelier to win. They are listed as the most likely winner, for the record.
            That call is the market’s team. Our own ratings’ chance is saved beside it and graded every week, a call
            they would make the other way is marked “Maximus disagrees”, and a game with no moneyline yet is called
            from the ratings.
          </p>
          <p className={h.prose}>
            A lean is different. Maximus ratings score every Division I team from this season’s results, starting
            each team from where it finished last season and adjusted for who the games were against and where they
            were played. Replayed on seven seasons of spreads, they land within about nine points of the final
            margin, close to the spread itself, but their side against the spread covers half the time at any gap
            (11,549-11,805), so
            their side is a lean. Leans carry a conviction of 25 to 49 and can never outrank a recommended pick.
          </p>
          <p className={h.prose}>
            What the ratings do not have: injuries, suspensions, or who sat out last week. When they sit far from
            the line, that is usually what they are missing, and the call is marked instead of promoted. Recommended
            picks are looked for on every Division I game; leans are written for games with a ranked team or a team
            we cover. Every call is locked before tip-off and graded against the final score, win or lose.
          </p>
        </div>
      </section>

      <p className={h.fine}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
