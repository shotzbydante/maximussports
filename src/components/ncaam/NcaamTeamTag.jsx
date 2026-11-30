/**
 * A team's logo next to its name. Every team mention on the NCAAM pages
 * goes through one of these so the logo is never missing.
 *
 *   <TeamTag team={game.teams.home} />        logo, rank, "Duke"
 *   <Matchup away={a} home={h} />             "Kansas at Duke", each with its logo
 *   <TeamText text="Duke lays 6.5" teams={[...]} />   prose with logos added inline
 *
 * College logos come with the game from the scores feed, so a team object
 * ({ name, logo, rank }) is passed around instead of a slug.
 */

import { splitTeamMentions } from './ncaamFormat';
import h from '../nfl/home/home.module.css';

/** A logo that hides itself if the image fails, so there is never a broken-image icon. */
export function NcaamLogo({ src, size = 24, className }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={className}
      loading="lazy"
      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
    />
  );
}

export function TeamTag({ team, text, size = 16, strong = false, showRank = true }) {
  if (!team) return null;
  return (
    <span className={`${h.tag} ${strong ? h.tagStrong : ''}`}>
      <NcaamLogo src={team.logo} size={size} />
      <span>
        {showRank && team.rank && !text ? <span className={h.small}>{team.rank} </span> : null}
        {text ?? team.name}
      </span>
    </span>
  );
}

/** "Kansas at Duke", each with its logo. A neutral-site game reads "vs". */
export function Matchup({ away, home, size = 16, neutral = false }) {
  return (
    <span className={h.matchupInline}>
      <TeamTag team={away} size={size} />
      <span className={h.small}>{neutral ? 'vs' : 'at'}</span>
      <TeamTag team={home} size={size} />
    </span>
  );
}

/** Plain text with a logo placed before each team it names. `teams` are the teams on screen. */
export function TeamText({ text, teams = [], size = 14 }) {
  const parts = splitTeamMentions(text, teams).map((p) => ({ ...p }));
  // Keep a possessive or closing punctuation on the same line as the team it belongs to.
  for (let i = 0; i < parts.length - 1; i += 1) {
    const tail = parts[i].team && !parts[i + 1].team ? /^(?:[’']s)?[.,;:!?)]*/.exec(parts[i + 1].text)?.[0] : '';
    if (tail) {
      parts[i].text += tail;
      parts[i + 1].text = parts[i + 1].text.slice(tail.length);
    }
  }
  return parts.map((part, i) => (
    part.team ? <TeamTag key={i} team={part.team} text={part.text} size={size} showRank={false} /> : part.text
  ));
}
