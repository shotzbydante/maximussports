/**
 * /ncaam/insights — college basketball picks.
 *
 * Maximus's picks first, then a call on every featured game four ways, then
 * the record, then how picks are made. Laid out like the NFL picks page.
 */

import NcaamPicksSection from '../../components/ncaam/NcaamPicks';
import NcaamSectionTabs from '../../components/ncaam/NcaamSectionTabs';
import NcaamScorecard from '../../components/ncaam/NcaamScorecard';
import { SectionHead } from '../../components/nfl/home/HomeParts';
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

      <NcaamPicksSection variant="full" />

      <NcaamScorecard />

      <section className={h.section} aria-label="How college basketball picks are made">
        <SectionHead title="How picks are made" />
        <div className={h.card}>
          <p className={h.prose}>
            The fair price for a game is the market’s own. Every sportsbook’s spread, total and moneyline is read,
            and the middle of them is the consensus. A pick is recommended only when one book’s line and price beat
            that consensus by a set margin of expected value. That is why each pick names its book: the edge is
            the price, and it is only there at that number or better.
          </p>
          <p className={h.prose}>
            A lean is different. Maximus ratings score every Division I team from this season’s results, adjusted
            for who the games were against and where they were played. When the ratings and the line disagree, the
            side the ratings prefer is the lean. Leans carry a conviction of 25 to 49 and can never outrank a
            recommended pick, which starts at 62. Conviction is a ranking, not a chance of winning.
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
