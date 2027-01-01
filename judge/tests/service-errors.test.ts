import { afterEach, expect, it, vi } from 'vitest';
import { finish } from '../worker/google.ts';
import { isHuman } from '../worker/human.ts';
import { sendCode } from '../worker/mail.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('reports the operation, status and reason without logging personal fields', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const detail = 'SamplePlayer test@example.com private-value';
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ error: 'invalid_grant', error_description: detail }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ name: 'rate_limit_exceeded', message: detail }, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ success: false, 'error-codes': ['timeout-or-duplicate', detail] }))
    .mockRejectedValueOnce(new Error(detail))
    .mockResolvedValueOnce(new Response(detail, { status: 502 })));

  const url = new URL('http://localhost/?code=example&state=start');
  expect(await finish({ id: 'id', secret: 'mock' }, url, { state: 'start', verifier: 'test', to: '/' })).toBeNull();
  const mail = () => sendCode('mock', 'test@example.com', '000000', 'en');
  expect(await mail()).toBe(false);
  expect(await isHuman({ site: 'mock', secret: 'mock' }, 'pass', '192.0.2.1')).toBe(false);
  expect(await mail()).toBe(false);
  expect(await mail()).toBe(false);
  expect(log).toHaveBeenCalledTimes(5);
  for (const [i, code] of ['invalid_grant', 'rate_limit_exceeded', 'timeout-or-duplicate', 'network', 'unknown'].entries()) {
    const [event] = log.mock.calls[i]!;
    expect(event).toMatchObject({ operation: ['Google sign-in', 'Resend email', 'Turnstile', 'Resend email', 'Resend email'][i],
      status: [400, 429, 200, null, 502][i], code, message: expect.stringMatching(/\w+ \w+/) });
  }
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/SamplePlayer|test@example|private-value/);
});
