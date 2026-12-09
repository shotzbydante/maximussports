/**
 * focusEmailCapture — take a signed-out reader to the email box already on
 * the page instead of to /settings.
 *
 * A tap on a "sign up" tile used to open /settings, a separate sign-up page
 * with none of the inline code step. Inside Instagram that page is where
 * readers left. When the page has an EmailCapture (under the first pick or
 * in the wall), scroll to it and put the cursor in it.
 *
 * Returns true when it found a box, so the caller can cancel the link.
 */
const ORDER = ['under_first_pick', 'called_pick', 'gate_wall'];

export function findEmailCapture(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return null;
  for (const placement of ORDER) {
    const el = root.querySelector(`input[data-email-capture="${placement}"]`);
    if (el) return el;
  }
  return root.querySelector('input[data-email-capture]');
}

export function focusEmailCapture(root) {
  const input = findEmailCapture(root);
  if (!input) return false;
  try {
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    input.scrollIntoView();
  }
  // Focus without a second jump; the scroll above already placed it.
  try { input.focus({ preventScroll: true }); } catch { input.focus(); }
  return true;
}
