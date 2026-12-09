import { describe, expect, it } from 'vitest';
import { countCauses, failureCause } from './socialFailure.js';

describe('failureCause', () => {
  it('calls an offseason "zero picks" failure a content problem, not the connection', () => {
    const c = failureCause({ response_stage: 'caption_build', error_message: '[CAPTION_VALIDATION_FAILED] Zero picks resolved. payload keys: pickEms,ats,leans,totals' });
    expect(c.cause).toBe('content');
    expect(c.summary).toMatch(/No picks for that day/);
  });
  it('flags an expired or rejected token as a connection problem', () => {
    expect(failureCause({ response_stage: 'create_media', error_message: 'Error validating access token: Session has expired · code 190' }).cause).toBe('connection');
    expect(failureCause({ response_stage: 'env', error_message: 'missing' }).cause).toBe('connection');
    expect(failureCause({ x_error: 'X no longer accepts the saved refresh token. Connect X again from the dashboard.' }, 'x').cause).toBe('connection');
  });
  it('calls a refused or timed-out publish a platform problem', () => {
    expect(failureCause({ response_stage: 'poll_container', error_message: 'Instagram processing timed out' }).cause).toBe('platform');
    expect(failureCause({ x_error: 'Too many requests' }, 'x').cause).toBe('platform');
  });
  it('counts by cause', () => {
    expect(countCauses([
      { response_stage: 'caption_build', error_message: 'Zero picks resolved' },
      { response_stage: 'env', error_message: '' },
    ])).toEqual({ connection: 1, content: 1, platform: 0, unknown: 0 });
  });
});
