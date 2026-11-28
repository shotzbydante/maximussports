/**
 * AskTopCall — the week's top call, already answered, at the top of an
 * empty conversation on the full chat page.
 *
 * Most visitors who arrive from an ad look for a few seconds and tap
 * nothing. This puts the product in front of them without a tap: the call,
 * its price and its reason, then two ways to go on. It spends none of the
 * visitor's questions.
 */

import { useEffect, useRef } from 'react';
import { track } from '../../analytics/index';
import AskCards, { Chips } from './AskCards';
import a from './ask.module.css';

export default function AskTopCall({ top, mascot, onAsk, disabled, now }) {
  const shown = useRef(false);
  useEffect(() => {
    if (!top || shown.current) return;
    shown.current = true;
    track('ask_top_call_shown', { sport: 'nfl', game_id: top.card.gameId, market: top.card.market, recommended: top.card.recommended });
  }, [top]);

  // Hold the space while it loads, so the prompts below do not jump.
  if (top === undefined) return <div className={a.topCallWait} aria-hidden="true" />;
  if (!top) return null;
  const { why, more } = top;
  return (
    <div className={`${a.bot} ${a.topCall}`}>
      <img className={a.face} src={mascot} alt="" width="28" height="28" />
      <div className={a.botBody}>
        <p className={`${a.words} ${a.lead}`}>{top.lead}</p>
        <AskCards cards={[top.card]} now={now} onAsk={null} disabled />
        <Chips items={[why, more]} onAsk={onAsk} disabled={disabled} source="top_call" />
      </div>
    </div>
  );
}
