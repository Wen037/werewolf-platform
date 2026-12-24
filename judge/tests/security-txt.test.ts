import { expect, test } from 'vitest';
import { securityTxt } from '../worker/security-txt.ts';

test('security.txt is plain text, and its end date moves along with today', async () => {
  const res = securityTxt(Date.UTC(2027, 0, 1));
  expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
  expect(await res.text()).toBe('Contact: mailto:fuwen.becky@gmail.com\nExpires: 2027-06-30T00:00:00Z\nPreferred-Languages: zh, en\n');
  expect(await securityTxt(Date.UTC(2028, 0, 1)).text()).toContain('Expires: 2028-06-29T00:00:00Z');
});
