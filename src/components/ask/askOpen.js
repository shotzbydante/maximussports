/**
 * How the Ask panel opens: fresh after a quiet spell, or where it left off.
 */

/**
 * A panel opened this long after the last message starts fresh: a greeting
 * and today's questions, with the earlier conversation one tap away. Older
 * answers are about games that have since been played.
 */
export const FRESH_AFTER_MS = 6 * 60 * 60 * 1000;

/** How long ago the thread's newest message was, or null when it carries no time. */
export function threadAge(messages, now = Date.now()) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const t = Date.parse(messages[i]?.createdAt || '');
    if (Number.isFinite(t)) return now - t;
  }
  return null;
}

/**
 * How many messages at the start of the thread to set aside: all of them up
 * to the first recent one (or one with no time yet, a question being sent),
 * but only when the thread's newest timed message is itself old.
 */
export function staleCount(messages, now = Date.now()) {
  const age = threadAge(messages, now);
  if (age === null || age <= FRESH_AFTER_MS) return 0;
  const i = messages.findIndex((m) => {
    const t = Date.parse(m?.createdAt || '');
    return !Number.isFinite(t) || now - t <= FRESH_AFTER_MS;
  });
  return i === -1 ? messages.length : i;
}

/** "6:12 PM" today, "Sat 8:48 PM" this week, "Dec 2" before that. */
export function whenLabel(iso, now = Date.now()) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const time = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (t.toDateString() === new Date(now).toDateString()) return time;
  if (now - t.getTime() < 6 * 24 * 60 * 60 * 1000) return `${t.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`;
  return t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "Evening, Dante." from the account's own name; no name, no comma. */
export function greeting(name, hour = new Date().getHours()) {
  const part = hour < 5 ? 'Evening' : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  const first = String(name || '').trim().split(/\s+/)[0];
  return first ? `${part}, ${first}.` : `Good ${part.toLowerCase()}.`;
}
