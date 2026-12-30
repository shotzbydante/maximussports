/**
 * /nba/insights — NBA picks.
 *
 * Maximus's picks first, then a call on every game four ways, then the
 * record, then how picks are made. Built from the same light pieces as the
 * NBA home page and laid out like the NFL picks page.
 */

import NbaPicksSection from '../../components/nba/home/NbaPicks';
import NbaSectionTabs from '../../components/nba/home/NbaSectionTabs';
import NbaScorecardReport from '../../components/nba/picks/NbaScorecardReport';
import { SectionHead } from '../../components/nfl/home/HomeParts';
import TrackRecordStrip from '../../components/trackRecord/TrackRecordStrip';
import SEOHead from '../../components/seo/SEOHead';
import h from '../../components/nfl/home/home.module.css';

export default function NbaPicks() {
  return (
    <div className={h.page}>
      <SEOHead
        title="NBA Odds Insights: Picks Against the Spread, Moneylines & Totals"
        description="NBA picks for tonight across spreads, moneylines and totals, each with the reasoning behind it, plus a lean on every game and a graded record."
      />
      <header className={h.header}>
        <div>
          <h1 className={h.title}>NBA picks</h1>
          <p className={h.meta}>The engine’s highest-conviction calls, each with its reason.</p>
        </div>
      </header>
      <NbaSectionTabs />

      <TrackRecordStrip sport="nba" recordHref="#record" />

      <NbaPicksSection variant="full" />

      <div id="record" className={h.anchor}>
        <NbaScorecardReport />
      </div>

      <section className={h.section} aria-label="How NBA picks are made">
        <SectionHead title="How picks are made" />
        <div className={h.card}>
          <p className={h.prose}>
            Picks are ranked by how likely they are to win. Every game still gets three calls: a side against the
            spread, the team most likely to win, and over or under. Lines are the consensus across sportsbooks.
          </p>
          <p className={h.prose}>
            We replayed 16,583 NBA games since 2012 against their true closing lines, feeding the model only what
            it would have known that morning. The closing spread and total were more accurate than anything we
            project, and no gap between our number and the line won more than about half the time. The one spot
            we used to recommend, the rested road team against a home team that played the night before, is
            805-764 (51.3%) against the closing spread. That is under break-even, so since Dec 30, 2026 it is a
            lean. Our projections now come from ratings built on every game of the last 14 months, rest, and who
            sat out each team's last game.
          </p>
          <p className={h.prose}>
            The flagship is the Top Play total. Over and under calls the engine ranks at its top level are graded
            live every night, and they carry their own running record on the ticket. Every kind of pick is scored
            separately each morning. When one wins less than 52.4% of its recent picks, which is break-even at
            standard prices, or its recent picks have been beaten by the closing line, it goes on probation: it is
            still posted and graded, but as a lean, until it recovers.
          </p>
          <p className={h.prose}>
            Everything else is a lean or a most-likely-winner call: saved and graded so the record is complete, but
            not a pick, and scored under 50. The model does not adjust for injuries. A star sitting out moves an NBA
            line more than anything it sees, so each pick lists who may miss the game and links to the full
            injury report. Check it before tip-off.
          </p>
        </div>
      </section>

      <p className={h.fine}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
