/** The front page and the game are one server with two addresses, so one sign-in works on both. */
export const DOMAIN = 'werewolf.sg';
export const HOME_ORIGIN = `https://${DOMAIN}`;
export const JUDGE_ORIGIN = `https://judge.${DOMAIN}`;

/** Only pages of this site and the front page, so a crafted link cannot send people elsewhere after signing in. */
export function safePath(to: string, origin: string): string {
  const url = URL.canParse(to, origin) ? new URL(to, origin) : null;
  return url && [origin, HOME_ORIGIN].includes(url.origin) ? url.href : `${origin}/`;
}
