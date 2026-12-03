import { describe, it, expect } from 'vitest';
import { getSubject, renderHTML, renderText } from './inviteEmail.js';
import { findVoiceIssues } from '../../features/contentStudio/voice.js';

const LINK = 'https://maximussports.ai/join?ref=dante';

describe('friend invite', () => {
  it('names the inviter and carries their link on both buttons', () => {
    const html = renderHTML({ inviterName: 'Dante', inviteLink: LINK });
    expect(getSubject({ inviterName: 'Dante' })).toBe('Dante invited you to Maximus Sports');
    expect(html).toContain('Dante wants you on Maximus Sports.');
    expect((html.match(/join\?ref=dante/g) || []).length).toBe(2);
    expect(renderText({ inviterName: 'Dante', inviteLink: LINK })).toContain(LINK);
  });

  it('describes the product as it is, with no sample games', () => {
    const html = renderHTML({ inviteLink: LINK });
    expect(html).toContain('A friend wants you');
    expect(html).not.toMatch(/college basketball intelligence platform|Duke|Creighton|bracket|Model Edge/i);
    expect(html).not.toMatch(/undefined|NaN/);
    expect(findVoiceIssues(renderText({ inviterName: 'Dante', inviteLink: LINK }))).toEqual([]);
  });

  it('escapes a name someone typed', () => {
    expect(renderHTML({ inviterName: '<b>x</b>', inviteLink: LINK })).not.toContain('<b>x</b>');
  });
});
