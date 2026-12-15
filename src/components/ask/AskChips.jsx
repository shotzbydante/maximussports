/**
 * AskChips — a row of questions that start Ask Maximus from wherever they sit.
 *
 * A tap opens the chat in place and sends the question, so the answer is the
 * next thing the visitor sees. Each chip is also a plain link to the chat
 * page with the question on it, which is what happens when chat is not open
 * to this visitor or the script has not loaded.
 *
 * Give every placement its own `source` ("max_heat_pick", "game_matchup"…):
 * it rides on `ask_opened` and `ask_message_sent`, so each spot can be judged
 * on whether its questions get asked.
 *
 * @param {object} props
 * @param {string[]} props.items     the questions, most useful first
 * @param {string}   props.source    where on the page this row sits
 * @param {string}  [props.label]    a short lead-in ("Ask Maximus")
 * @param {'light'|'dark'} [props.tone]  light: on a white card; dark: on the navy field
 * @param {object}  [props.detail]   extra properties for the click event
 * @param {string}  [props.sport]    the section the row sits in ('nfl', 'ncaam'): picks the mascot and tags the event
 * @param {string}  [props.league]   'ncaam' or 'nba' to send the question as that sport, on a page that carries more than one
 */

import { Link } from 'react-router-dom';
import { track } from '../../analytics/index';
import { mascotFor } from '../../brand/mascots';
import { useAsk } from './askState';
import c from './AskChips.module.css';

const askHref = (question) => `/ask?q=${encodeURIComponent(question)}`;

export default function AskChips({ items = [], source, label = 'Ask Maximus', tone = 'light', detail = {}, sport = 'nfl', league = null }) {
  const { enabled, openAsk } = useAsk();
  const list = items.filter(Boolean);
  if (list.length === 0) return null;
  const face = mascotFor(sport).flat;

  const onClick = (question, i) => (e) => {
    track('ask_chip_click', { sport, source, position: i + 1, ...detail });
    if (!enabled) return;                       // follow the link to the chat page
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let a new tab be a new tab
    e.preventDefault();
    openAsk({ question, source, league });
  };

  return (
    <div className={`${c.row} ${tone === 'dark' ? c.dark : c.light}`}>
      {label && (
        <span className={c.label}>
          <img src={face} alt="" width="20" height="20" />
          {label}
        </span>
      )}
      <ul className={c.chips}>
        {list.map((question, i) => (
          <li key={question}>
            <Link className={c.chip} to={askHref(question)} onClick={onClick(question, i)}>{question}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
