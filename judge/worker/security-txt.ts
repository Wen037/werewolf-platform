/** For people who find a security hole, see RFC 9116. The address is public. */
const CONTACT = 'mailto:fuwen.becky@gmail.com';
const DAY_MS = 86_400_000;
/** The standard asks for less than a year. */
const VALID_DAYS = 180;

/** The end date is counted from today, so that the file never runs out unnoticed. */
export function securityTxt(now: number): Response {
  const expires = new Date(now + VALID_DAYS * DAY_MS).toISOString().replace(/\.\d+Z$/, 'Z');
  return new Response(`Contact: ${CONTACT}\nExpires: ${expires}\nPreferred-Languages: zh, en\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
}
