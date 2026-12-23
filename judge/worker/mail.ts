import type { Lang } from '../shared/boards.ts';
import { DOMAIN } from '../shared/site.ts';
import { CODE_MINUTES } from './email-codes.ts';

const texts = {
  zh: (code: string) => ({
    from: '坡の狼人杀',
    subject: `${code} 是你的登录码`,
    text: `你的登录码是 ${code}，${CODE_MINUTES} 分钟内有效。\n\n请只在 ${DOMAIN} 上输入，不要告诉别人。如果不是你要登录，不用理会这封邮件。\n`,
  }),
  en: (code: string) => ({
    from: 'Werewolf SG',
    subject: `${code} is your sign-in code`,
    text: `Your sign-in code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nOnly enter it on ${DOMAIN}, and do not share it. If you did not ask for it, you can ignore this email.\n`,
  }),
};

/** Sends through Resend. The domain has to be verified there first. */
export async function sendCode(key: string, to: string, code: string, lang: Lang): Promise<boolean> {
  const { from, subject, text } = texts[lang](code);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `${from} <login@${DOMAIN}>`, to: [to], subject, text }),
    });
    if (!res.ok) console.error('Resend refused the email', res.status, (await res.text()).replaceAll(to, '(address)'));
    return res.ok;
  } catch (e) {
    console.error('Could not reach Resend', e);
    return false;
  }
}
