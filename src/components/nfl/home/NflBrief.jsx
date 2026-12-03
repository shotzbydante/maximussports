/**
 * NflBrief — the brief on the NFL home page.
 *
 * A headline for this minute and Maximus's own read, then two short lists
 * you can flip between (what is live, what is next). Each list shows its
 * first two games; the rest, the three numbers and the playoff picture
 * open with one "Read the full brief" control, so a phone sees the gist
 * in one screen.
 * The copy comes from /api/nfl/chat/homeSummary; the scores, clocks and
 * kickoff times beside each line come from the live games feed, so they
 * are current even when the copy is a few minutes old.
 */

import { useState } from 'react';
import { mascotFor } from '../../../brand/mascots';
import NflLogo from '../NflLogo';
import { TeamText } from './NflTeamTag';
import { kickoffShort } from './format';
import h from './home.module.css';

function updatedText(iso) {
  if (!iso) return '';
  try { return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); } catch { return ''; }
}

function LiveHead({ game }) {
  const { away, home } = game.teams;
  const gs = game.gameState || {};
  return (
    <div className={h.brRowHead}>
      <span className={h.ipScore}>
        <NflLogo slug={away.slug} src={away.logo} size={18} />
        <span>{away.abbrev}</span><b>{away.score ?? ''}</b>
        <NflLogo slug={home.slug} src={home.logo} size={18} />
        <span>{home.abbrev}</span><b>{home.score ?? ''}</b>
      </span>
      {game.status === 'final'
        ? <span className={h.small}>Final</span>
        : <span className={`${h.chip} ${h.chipLive}`}><span className={h.dot} aria-hidden="true" />{gs.isHalftime ? 'Half' : gs.periodLabel || 'Live'}</span>}
    </div>
  );
}

function NextHead({ game }) {
  const { away, home } = game.teams;
  return (
    <div className={h.brRowHead}>
      <span className={h.ipScore}>
        <NflLogo slug={away.slug} src={away.logo} size={18} />
        <span>{away.abbrev}</span>
        <span className={h.small}>at</span>
        <NflLogo slug={home.slug} src={home.logo} size={18} />
        <span>{home.abbrev}</span>
      </span>
      <span className={h.small}>{[kickoffShort(game.startTime), game.broadcast?.network].filter(Boolean).join(', ')}</span>
    </div>
  );
}

const PREVIEW = 2;

function Items({ items, games, kind }) {
  return (
    <ul className={h.brList}>
      {items.map((item) => {
        const game = games.get(String(item.gameId));
        return (
          <li key={item.gameId} className={h.brRow}>
            {game && (kind === 'now' && game.status !== 'upcoming' ? <LiveHead game={game} /> : <NextHead game={game} />)}
            <p className={h.brText}><TeamText text={item.text} abbrev size={14} /></p>
          </li>
        );
      })}
    </ul>
  );
}

export default function NflBrief({ brief, games = [], generatedAt, onRefresh, refreshing }) {
  const byId = new Map(games.map((g) => [String(g.gameId), g]));
  // A line about a game is only shown under the list that still fits it:
  // a game that has kicked off since the brief was written moves out of "next".
  const now = (brief.now || []).filter((x) => byId.get(String(x.gameId))?.status !== 'upcoming');
  const next = (brief.next || []).filter((x) => { const g = byId.get(String(x.gameId)); return !g || g.status === 'upcoming'; });
  const tabs = [
    now.length > 0 && { key: 'now', label: 'Live now', count: now.length },
    next.length > 0 && { key: 'next', label: 'Up next', count: next.length },
  ].filter(Boolean);
  // The reader's choice holds only while that list still has something in it.
  const [chosen, setChosen] = useState(null);
  const tab = tabs.some((t) => t.key === chosen) ? chosen : (tabs[0]?.key || 'now');
  const setTab = setChosen;
  const [more, setMore] = useState(false);
  const stamp = updatedText(generatedAt);
  const listKind = tab === 'next' && next.length > 0 ? 'next' : now.length > 0 ? 'now' : 'next';
  const list = listKind === 'next' ? next : now;
  const hidden = Math.max(0, list.length - PREVIEW);
  const hasMore = hidden > 0 || brief.numbers?.length > 0 || !!brief.also;
  // On a wide screen the numbers already show, so the control only appears there for more games or the playoff picture.
  const moreWide = hidden > 0 || !!brief.also;

  return (
    <div className={h.brief}>
      <div className={h.brHero}>
        <div className={h.brHeroText}>
          <h3 className={h.brHeadline}><TeamText text={brief.headline} size={22} /></h3>
          {brief.dek && <p className={h.brDek}><TeamText text={brief.dek} abbrev size={14} /></p>}
        </div>
        <img className={h.brMascot} src={mascotFor('nfl').flat} alt="" width="56" height="56" />
      </div>

      {brief.take && (
        <div className={h.brTake}>
          <span className={h.brTakeLabel}>Maximus says</span>
          <p><TeamText text={brief.take} abbrev size={14} /></p>
        </div>
      )}

      {tabs.length > 0 && (
        <div className={h.brBody}>
          {tabs.length > 1 && (
            <div className={h.brTabs} role="group" aria-label="Brief sections">
              {tabs.map((t) => (
                <button key={t.key} type="button" className={`${h.seg} ${tab === t.key ? h.segOn : ''}`} aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
                  {t.label} <span className={h.brCount}>{t.count}</span>
                </button>
              ))}
            </div>
          )}
          {tabs.length === 1 && <p className={h.brLabel}>{tabs[0].label}</p>}
          <Items items={more ? list : list.slice(0, PREVIEW)} games={byId} kind={listKind} />
        </div>
      )}

      {/* The numbers stay in view on a wide screen; on a phone they open with the rest. */}
      {brief.numbers?.length > 0 && (
        <div className={`${h.brNumbers} ${more ? '' : h.phoneHide}`}>
          {brief.numbers.map((n) => (
            <div key={`${n.value}-${n.label}`} className={h.brNumber}>
              <b className={String(n.value).length > 5 ? h.brNumberLong : undefined}>{n.value}</b>
              <span>{n.label}</span>
            </div>
          ))}
        </div>
      )}

      {brief.also && more && <p className={h.brAlso}><TeamText text={brief.also} size={14} /></p>}

      <div className={h.brFoot}>
        <span className={h.small}>{stamp ? `Written ${stamp}` : ''}</span>
        <span className={h.brFootActions}>
          {hasMore && (
            <button type="button" className={`${h.linkBtn} ${moreWide || more ? '' : h.phoneOnly}`} style={{ marginTop: 0 }} onClick={() => setMore((v) => !v)} aria-expanded={more}>
              {more ? 'Show less' : 'Read the full brief'}
            </button>
          )}
          {onRefresh && (
            <button type="button" className={h.iconBtn} style={{ marginLeft: 0 }} onClick={onRefresh} disabled={refreshing} aria-label="Rewrite the brief" title="Rewrite the brief">
              <svg className={refreshing ? h.spin : undefined} width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
