/**
 * Sealing for the tokens the social engine keeps in the database (X access and
 * refresh tokens). AES-256-GCM with a key from SOCIAL_SEAL_KEY (any long random
 * string; it is hashed to 32 bytes). Without the key nothing is sealed, and the
 * callers refuse to store a token.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

function key(env = process.env) {
  const raw = String(env.SOCIAL_SEAL_KEY ?? '').trim();
  return raw.length >= 16 ? createHash('sha256').update(raw).digest() : null;
}

export function canSeal(env = process.env) {
  return Boolean(key(env));
}

/** 'ok', 'missing' or 'short' (set, but under 16 characters). Never says anything about the value itself. */
export function sealKeyState(env = process.env) {
  const raw = String(env.SOCIAL_SEAL_KEY ?? '').trim();
  if (!raw) return 'missing';
  return raw.length >= 16 ? 'ok' : 'short';
}

/** Seals a string. Returns null when no key is configured. */
export function seal(plain, env = process.env) {
  const k = key(env);
  if (!k || typeof plain !== 'string') return null;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [PREFIX, iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

/** Opens a sealed string; null when it cannot be opened (no key, other key, damaged). */
export function open(sealed, env = process.env) {
  const k = key(env);
  if (!k || typeof sealed !== 'string') return null;
  const [p, iv, tag, ct] = sealed.split('.');
  if (p !== PREFIX || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
