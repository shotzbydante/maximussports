import { describe, it, expect } from 'vitest';
import { normalizeEmail, emailProblem, isValidEmail, emailProblemMessage, emailProvider } from './emailAddress.js';

describe('cleaning a typed address', () => {
  it('removes what phones add without asking', () => {
    expect(normalizeEmail(' Fan@Gmail.com ').email).toBe('fan@gmail.com');
    expect(normalizeEmail('fan @gmail. com').email).toBe('fan@gmail.com');
    expect(normalizeEmail('fan@gmail.com.').email).toBe('fan@gmail.com');
    expect(normalizeEmail('mailto:fan@gmail.com').email).toBe('fan@gmail.com');
    expect(normalizeEmail('fan@gmail.com').fixed).toBe(false);
  });

  it('corrects common misspellings of the big mail domains', () => {
    expect(normalizeEmail('fan@gmial.com')).toEqual({ email: 'fan@gmail.com', fixed: true });
    expect(normalizeEmail('fan@yahoo.con')).toEqual({ email: 'fan@yahoo.com', fixed: true });
    expect(normalizeEmail('fan@icloud.co')).toEqual({ email: 'fan@icloud.com', fixed: true });
    expect(normalizeEmail('fan@hotmial.com').email).toBe('fan@hotmail.com');
    // A real domain is left alone.
    expect(normalizeEmail('fan@gmail.co.uk').email).toBe('fan@gmail.co.uk');
  });
});

describe('saying what is wrong', () => {
  it('accepts real addresses', () => {
    for (const ok of ['fan@gmail.com', 'first.last+nfl@sub.example.co.uk', 'FAN@ICLOUD.COM ', 'fan@gmail.con']) {
      expect(emailProblem(ok)).toBeNull();
      expect(isValidEmail(ok)).toBe(true);
    }
  });

  it('names the problem', () => {
    expect(emailProblem('')).toBe('empty');
    expect(emailProblem(null)).toBe('empty');
    expect(emailProblem('fangmail.com')).toBe('no_at');
    expect(emailProblem('@gmail.com')).toBe('no_local');
    expect(emailProblem('fan@')).toBe('no_domain');
    expect(emailProblem('fan@gmail')).toBe('no_tld');
    expect(emailProblem('fan@gmail.c')).toBe('no_tld');
    expect(emailProblem('fan@@gmail.com')).toBe('bad_chars');
    expect(emailProblem(`${'a'.repeat(250)}@b.com`)).toBe('too_long');
    for (const p of ['empty', 'no_at', 'no_tld', 'bad_chars']) expect(emailProblemMessage(p)).toMatch(/\w/);
  });
});

describe('the mail provider, for deliverability charts', () => {
  it('buckets the domain and never returns the address', () => {
    expect(emailProvider('a@gmail.com')).toBe('gmail');
    expect(emailProvider('a@yahoo.com')).toBe('yahoo');
    expect(emailProvider('a@icloud.com')).toBe('icloud');
    expect(emailProvider('a@me.com')).toBe('icloud');
    expect(emailProvider('a@hotmail.com')).toBe('microsoft');
    expect(emailProvider('a@msn.com')).toBe('microsoft');
    expect(emailProvider('a@example.org')).toBe('other');
  });
});
