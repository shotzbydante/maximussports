/**
 * Email addresses typed into the sign-up fields, cleaned and checked the
 * same way in the browser and on the server.
 *
 * Phones add things people do not mean to type: a space after autofill, a
 * trailing full stop, a capital letter. Those are fixed quietly. A handful
 * of common misspellings of the big mail domains (gmial.com, yahoo.con) are
 * corrected too, and the address is shown back on the code step so a wrong
 * fix can be changed.
 *
 * `emailProblem` says why something is not an address, for analytics only.
 * Nothing here sends the address anywhere.
 */

const DOMAIN_FIXES = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com',
  'gmail.con': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.comm': 'gmail.com', 'gmail.cim': 'gmail.com',
  'yahoo.con': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yhoo.com': 'yahoo.com',
  'icloud.con': 'icloud.com', 'icloud.co': 'icloud.com', 'iclod.com': 'icloud.com', 'icoud.com': 'icloud.com', 'icloud.cm': 'icloud.com',
  'hotmail.con': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com',
  'outlook.con': 'outlook.com', 'outlook.co': 'outlook.com', 'outlok.com': 'outlook.com',
  'aol.con': 'aol.com', 'comcast.con': 'comcast.net',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;

/**
 * The address as we will use it: no whitespace anywhere, lower case, no
 * trailing dots or commas, a known misspelt domain corrected.
 * Returns { email, fixed } where `fixed` is true if the domain was corrected.
 */
export function normalizeEmail(raw) {
  let v = String(raw ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  v = v.replace(/^mailto:/, '').replace(/[.,;]+$/, '');
  const at = v.lastIndexOf('@');
  if (at < 1) return { email: v, fixed: false };
  const domain = v.slice(at + 1);
  const fix = DOMAIN_FIXES[domain];
  return fix ? { email: `${v.slice(0, at)}@${fix}`, fixed: true } : { email: v, fixed: false };
}

/** null for a usable address, else why not: empty | too_long | no_at | no_local | no_domain | no_tld | bad_chars. */
export function emailProblem(raw) {
  const v = normalizeEmail(raw).email;
  if (!v) return 'empty';
  if (v.length > 254) return 'too_long';
  const at = v.lastIndexOf('@');
  if (at === -1) return 'no_at';
  if (at === 0) return 'no_local';
  const domain = v.slice(at + 1);
  if (!domain) return 'no_domain';
  if (!domain.includes('.') || /\.[^.]?$/.test(domain)) return 'no_tld';
  if (!EMAIL_RE.test(v) || (v.match(/@/g) || []).length > 1 || domain.includes('..')) return 'bad_chars';
  return null;
}

export function isValidEmail(raw) {
  return emailProblem(raw) === null;
}

/** What to tell someone whose address will not do. */
export function emailProblemMessage(problem) {
  if (problem === 'empty') return 'Enter your email address.';
  if (problem === 'no_at') return 'An email address needs an @, like you@gmail.com.';
  if (problem === 'no_tld' || problem === 'no_domain') return 'Check the end of the address, like @gmail.com.';
  return 'That does not look like an email address. Check it and try again.';
}

/** The mail provider, bucketed, for deliverability charts. Never the address. */
export function emailProvider(raw) {
  const v = normalizeEmail(raw).email;
  const domain = v.slice(v.lastIndexOf('@') + 1);
  if (/^(gmail|googlemail)\.com$/.test(domain)) return 'gmail';
  if (/^(yahoo|ymail|rocketmail|aol)\./.test(domain)) return 'yahoo';
  if (/^(icloud|me|mac)\.com$/.test(domain)) return 'icloud';
  if (/^(hotmail|outlook|live|msn)\./.test(domain)) return 'microsoft';
  return 'other';
}
