import { describe, it, expect, vi, beforeEach } from 'vitest';

const generateLink = vi.fn();
const sendEmail = vi.fn();
vi.mock('../_lib/supabaseAdmin.js', () => ({ getSupabaseAdmin: () => ({ auth: { admin: { generateLink } } }) }));
vi.mock('../_lib/sendEmail.js', () => ({ sendEmail: (...a) => sendEmail(...a) }));

const { default: handler } = await import('./send-confirm-signup.js');

function call(body) {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: 'POST', body }, res).then(() => res);
}

let n = 0;
const fresh = () => `fan${++n}@gmail.com`;

describe('POST /api/auth/send-confirm-signup', () => {
  beforeEach(() => {
    generateLink.mockReset().mockResolvedValue({ data: { properties: { action_link: 'https://x/verify', email_otp: '482913' } }, error: null });
    sendEmail.mockReset().mockResolvedValue({ id: 'e1' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('says ok only when the email went out, with the code in it', async () => {
    const res = await call({ email: ` ${fresh().toUpperCase()} `, next: '/nfl/insights' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(sendEmail.mock.calls[0][0].subject).toContain('482913');
    expect(generateLink.mock.calls[0][0].email).toMatch(/^fan\d+@gmail\.com$/);
  });

  it('corrects a misspelt domain before sending', async () => {
    await call({ email: 'someone@gmial.com' });
    expect(generateLink.mock.calls[0][0].email).toBe('someone@gmail.com');
  });

  it('turns away something that is not an address', async () => {
    const res = await call({ email: 'fan@gmail' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ ok: false, reason: 'invalid' });
    expect(generateLink).not.toHaveBeenCalled();
  });

  it('reports a failed send instead of pretending, and lets them retry at once', async () => {
    const email = fresh();
    sendEmail.mockRejectedValueOnce(new Error('Resend 500'));
    const res = await call({ email });
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ ok: false, reason: 'send_failed' });
    expect((await call({ email })).statusCode).toBe(200);
  });

  it('reports a Supabase failure', async () => {
    generateLink.mockResolvedValueOnce({ data: null, error: { message: 'Email rate limit exceeded' } });
    const res = await call({ email: fresh() });
    expect(res.statusCode).toBe(502);
  });

  it('says when one went out under a minute ago', async () => {
    const email = fresh();
    await call({ email });
    const res = await call({ email });
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({ ok: false, reason: 'throttled' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
});
