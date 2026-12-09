import { describe, it, expect } from 'vitest';
import { renderHTML, renderText, getSubject, BENEFITS } from './confirmSignup.js';

const URL = 'https://example.supabase.co/auth/v1/verify?token=abc&type=magiclink';

describe('confirm signup email', () => {
  it('puts the confirm button before the benefits and the raw link last', () => {
    const html = renderHTML({ confirmUrl: URL });
    const button = html.indexOf('>\n                Confirm email');
    const benefits = html.indexOf(BENEFITS[0][0]);
    const fallback = html.indexOf('Button not working?');
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(benefits);
    expect(benefits).toBeLessThan(fallback);
  });

  it('leads with football and no longer sells one sport', () => {
    const html = renderHTML({ confirmUrl: URL });
    expect(BENEFITS[0][0]).toMatch(/NFL/);
    expect(html).not.toMatch(/college basketball intelligence/i);
    expect(html).not.toMatch(/header-banner/);
  });

  it('escapes the link and keeps it usable', () => {
    const html = renderHTML({ confirmUrl: URL });
    expect(html).toContain('token=abc&amp;type=magiclink');
    expect(renderText({ confirmUrl: URL })).toContain(URL);
  });

  it('the welcome version has no confirm link and asks for one thing: pick your teams', () => {
    const html = renderHTML({ isWelcome: true });
    expect(html).not.toMatch(/Button not working/);
    expect(html).toContain('https://maximussports.ai/nfl/teams?utm_source=email');
    expect(html).toContain('Pick your teams');
    expect(html).toContain('Follow your team');
    expect(html).toContain('Ask Maximus');
    // The confirm email keeps to its one job.
    expect(renderHTML({ confirmUrl: URL })).not.toContain('Follow your team');
    expect(getSubject({ isWelcome: true })).toBe('Welcome to Maximus Sports');
  });

  it('shows the code above the button, grouped in fours, and leads the subject with it', () => {
    const html = renderHTML({ confirmUrl: URL, code: '37875203' });
    const button = html.indexOf('Or confirm with one tap');
    const code = html.indexOf('3787 5203');
    expect(code).toBeGreaterThan(-1);
    expect(code).toBeLessThan(button);
    expect(html).toContain('Type all 8 digits');
    expect(renderText({ confirmUrl: URL, code: '37875203' })).toMatch(/Your code: 3787 5203[\s\S]*Or confirm with one tap/);
    expect(getSubject({ code: '37875203' })).toBe('37875203 is your Maximus Sports code');
  });

  it('keeps a six-digit code whole', () => {
    const html = renderHTML({ confirmUrl: URL, code: '482913' });
    expect(html).toContain('482913');
    expect(renderText({ confirmUrl: URL, code: '482913' })).toContain('482913');
    expect(getSubject({ code: '482913' })).toBe('482913 is your Maximus Sports code');
  });

  it('describes Free and Pro as they are today', () => {
    const html = renderHTML({ isWelcome: true });
    expect(html).toContain('10 Ask Maximus questions a day');
    expect(html).toContain('$7.99 a month');
    expect(html).not.toMatch(/Standard AI intel|Premium AI intel|injury alerts/);
  });

  it('leaves the code out when there is none or it is not digits', () => {
    expect(renderHTML({ confirmUrl: URL })).not.toMatch(/Your code/);
    expect(renderHTML({ confirmUrl: URL, code: '<b>1</b>' })).not.toMatch(/Your code/);
    expect(renderHTML({ isWelcome: true, code: '482913' })).not.toContain('482913');
    expect(getSubject({ code: 'abc' })).toBe('Confirm your email for Maximus Sports');
    expect(getSubject()).toBe('Confirm your email for Maximus Sports');
  });
});
