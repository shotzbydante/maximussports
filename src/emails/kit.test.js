import { describe, it, expect } from 'vitest';
import { tagged, button, mascotFor, EMAIL_NAMES, COLOR } from './kit.js';
import { EmailShell } from './EmailShell.js';
import { DEFAULT_EMAIL_PREFS } from '../../api/_lib/emailDefaults.js';
import { signUnsubscribe, verifyUnsubscribe, unsubscribeUrl, unsubscribeHeaders } from '../../api/_lib/unsubscribe.js';
import { input } from './dailyBrief/fixture.nov23.js';
import { buildDailyBrief } from './dailyBrief/model.js';
import { renderHTML as renderBrief, renderText as renderBriefText } from './templates/theDailyBrief.js';

describe('email kit', () => {
  it('tags our links with the email and the block, and leaves other links alone', () => {
    expect(tagged('/nfl/teams/chiefs', 'daily_brief', 'your_teams'))
      .toBe('https://maximussports.ai/nfl/teams/chiefs?utm_source=email&utm_medium=email&utm_campaign=daily_brief&utm_content=your_teams');
    expect(tagged('https://maximussports.ai/settings?uid=7', 'nfl_picks')).toContain('uid=7&utm_source=email');
    expect(tagged('https://checkout.stripe.com/c/pay_1', 'checkout_recovery')).toBe('https://checkout.stripe.com/c/pay_1');
    expect(tagged('/record', '')).toBe('https://maximussports.ai/record');
  });

  it('has a name for every email a reader can switch off', () => {
    for (const key of Object.keys(DEFAULT_EMAIL_PREFS)) expect(EMAIL_NAMES[key], key).toBeTruthy();
  });

  it('gives each sport its own mascot, football by default', () => {
    expect(mascotFor('nba')).toMatch(/mascot-basketball\.png$/);
    expect(mascotFor('mlb')).toMatch(/mascot-mlb\.png$/);
    expect(mascotFor()).toMatch(/\/mascot\.png$/);
  });

  it('draws one button style', () => {
    const html = button('See the pick', 'https://maximussports.ai/nfl?a=1&b=2');
    expect(html).toContain(COLOR.blue);
    expect(html).toContain('a=1&amp;b=2');
  });
});

describe('the shared frame', () => {
  it('shows an unsubscribe link only when it has one, and tags its own links', () => {
    const withLink = EmailShell({ content: '', campaign: 'daily_brief', unsubscribeUrl: 'https://maximussports.ai/api/email/unsubscribe?u=1', emailName: 'The Daily Brief' });
    expect(withLink).toContain('Unsubscribe from The Daily Brief');
    expect(withLink).toContain('utm_campaign=daily_brief&utm_content=footer_manage');
    expect(EmailShell({ content: '' })).not.toContain('Unsubscribe');
  });
});

describe('unsubscribe links', () => {
  const KEY = 'test-secret';
  it('work for that account and that email only', () => {
    const sig = signUnsubscribe('user-1', 'global_briefing', KEY);
    expect(verifyUnsubscribe('user-1', 'global_briefing', sig, KEY)).toBe(true);
    expect(verifyUnsubscribe('user-2', 'global_briefing', sig, KEY)).toBe(false);
    expect(verifyUnsubscribe('user-1', 'nfl_picks', sig, KEY)).toBe(false);
    expect(verifyUnsubscribe('user-1', 'global_briefing', sig, 'other-secret')).toBe(false);
    expect(verifyUnsubscribe('user-1', 'plan_tier', signUnsubscribe('user-1', 'plan_tier', KEY), KEY)).toBe(false);
  });

  it('are left out when they cannot be signed', () => {
    expect(unsubscribeUrl('user-1', 'global_briefing', '')).toBe('');
    expect(unsubscribeHeaders('')).toBeUndefined();
    const url = unsubscribeUrl('user-1', 'nfl_picks', KEY);
    expect(url).toMatch(/^https:\/\/maximussports\.ai\/api\/email\/unsubscribe\?u=user-1&e=nfl_picks&s=/);
    expect(unsubscribeHeaders(url)).toEqual({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  });
});

describe('the Daily Brief on the kit', () => {
  const dailyBrief = buildDailyBrief(input);
  it('carries no sportsbook partner block', () => {
    const html = renderBrief({ dailyBrief });
    expect(html).not.toMatch(/XBet|MyBookie|webpartners/i);
  });
  it('offers the unsubscribe link in HTML and text', () => {
    const data = { dailyBrief, unsubscribeUrl: 'https://maximussports.ai/api/email/unsubscribe?u=1&e=global_briefing&s=x' };
    expect(renderBrief(data)).toContain('Unsubscribe from The Daily Brief');
    expect(renderBriefText(data)).toContain('Unsubscribe from The Daily Brief: https://');
  });
});
