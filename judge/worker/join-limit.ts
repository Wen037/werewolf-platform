/**
 * How long (in seconds) one address must wait before its next password try on a room,
 * once it has got the password wrong `wrong` times.
 *
 * The first 5 wrong tries cost nothing, so a few typos at a shared table are free.
 * From the 6th the wait climbs by ten seconds each time (6→10, 7→20, 8→30, 9→40, 10→50),
 * and from the 11th it doubles (11→100, 12→200, 13→400, …). Guessing a three-digit
 * password then takes far longer than a room is ever open, so it cannot be brute-forced.
 */
export function joinWaitSeconds(wrong: number): number {
  if (wrong <= 5) return 0;
  if (wrong <= 10) return (wrong - 5) * 10;
  return 100 * 2 ** (wrong - 11);
}
