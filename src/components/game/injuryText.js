/** Wording shared by the game report and the note on pick cards. */

const WORD = { out: 'out', doubtful: 'doubtful', questionable: 'questionable', dayToDay: 'day-to-day' };
const ORDER = ['out', 'doubtful', 'questionable', 'dayToDay'];

/** "2 out, 1 questionable" for one team's summary; '' when nobody may miss the game. */
export function countsText(summary) {
  if (!summary) return '';
  return ORDER.filter((k) => summary[k] > 0).map((k) => `${summary[k]} ${WORD[k]}`).join(', ');
}

/** "L. James": short enough for a card. Single names and suffixes are left readable. */
export function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  if (parts.length < 2) return parts[0] || '';
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

/** "L. James, A. Reaves and 1 more" from a summary's players, worst status first. */
export function namesText(summary, max = 2) {
  const players = summary?.players || [];
  if (players.length === 0) return '';
  const shown = players.slice(0, max).map((p) => shortName(p.name));
  const more = (summary.gameWeek || players.length) - shown.length;
  return more > 0 ? `${shown.join(', ')} +${more}` : shown.join(', ');
}

/** True when a team has someone ruled out or doubtful: the cases worth a warning colour. */
export const hasAbsence = (summary) => !!summary && (summary.out > 0 || summary.doubtful > 0);

/** "Updated 10:42 AM" in the reader's time zone. */
export function updatedText(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Updated ${time}` : `Updated ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

/** "3h ago" */
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const m = Math.max(1, Math.floor((now - t) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** "Dec 20" for an expected return date. */
export function returnText(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
