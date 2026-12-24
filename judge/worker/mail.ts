import type { Lang } from '../shared/boards.ts';
import { DOMAIN } from '../shared/site.ts';
import { CODE_MINUTES, SITE_DAY } from './email-codes.ts';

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

export const sendCode = (key: string, to: string, code: string, lang: Lang) => send(key, [to], texts[lang](code));

/** Tells the admins that far more codes than usual were sent today. */
export const sendWarning = (key: string, admins: string[]) =>
  send(key, admins, {
    from: '坡の狼人杀',
    subject: `登录码一天内已经发了 ${SITE_DAY.warn} 封`,
    text: `过去 24 小时发出了 ${SITE_DAY.warn} 封登录码，比平常多，可能有人在刷。\n\n新邮箱最多发到 ${SITE_DAY.newcomers} 封，注册过的邮箱最多发到 ${SITE_DAY.all} 封，之后只能用 Google 登录。\n\n到 Cloudflare 后台的 Security > Analytics 看是哪些 IP，再到 Security rules 拦掉它们。\n`,
  });

/** Tells an admin about a new sign-in to their own account. It rarely comes, so a stranger's stands out. */
export const sendSignedIn = (key: string, admin: string, ip: string, now = Date.now()) =>
  send(key, [admin], {
    from: '坡の狼人杀',
    subject: '你的管理员账号有新登录',
    text: `时间：${new Date(now).toLocaleString('zh-CN', { timeZone: 'Asia/Singapore', hour12: false })}（新加坡时间）\nIP：${ip}\n\n是你自己登录的，就不用理会。\n\n不是你：马上打开 ${DOMAIN}，点自己的头像，再点「退出所有设备」。然后改掉这个邮箱的密码，因为能登录的人多半也进得了邮箱。\n`,
  });

/** Sends through Resend. The domain has to be verified there first. */
async function send(key: string, to: string[], { from, subject, text }: { from: string; subject: string; text: string }): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `${from} <login@${DOMAIN}>`, to, subject, text }),
    });
    if (!res.ok) console.error('Resend refused the email', res.status, to.reduce((said, address) => said.replaceAll(address, '(address)'), await res.text()));
    return res.ok;
  } catch (e) {
    console.error('Could not reach Resend', e);
    return false;
  }
}
