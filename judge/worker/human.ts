import { reportError } from './service-errors.ts';
import type { SignInWays } from './auth.ts';

/** What the page asks Turnstile for. A pass from another form is refused. */
export const CAPTCHA_ACTION = 'code';

/** Asks Turnstile whether the pass is real. Each pass works once. When Turnstile cannot be reached, nobody gets through. */
export async function isHuman(captcha: NonNullable<SignInWays['captcha']>, pass: unknown, ip: string): Promise<boolean> {
  if (typeof pass !== 'string' || !pass) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: captcha.secret, response: pass, remoteip: ip }),
    });
    const said = await res.json<{ success?: boolean; action?: string; 'error-codes'?: string[] }>();
    if (said.success === true) return said.action === CAPTCHA_ACTION;
    reportError('Turnstile', res.status, said['error-codes']?.[0]);
  } catch (error) {
    reportError('Turnstile', null, 'network', error);
  }
  return false;
}
