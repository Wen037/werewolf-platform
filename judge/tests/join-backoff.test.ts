import { describe, expect, it } from 'vitest';
import { joinWaitSeconds } from '../worker/join-limit.ts';

describe('joinWaitSeconds', () => {
  it('lets the first five wrong tries through with no wait', () => {
    for (let wrong = 0; wrong <= 5; wrong++) expect(joinWaitSeconds(wrong)).toBe(0);
  });

  it('adds ten seconds a time from the sixth to the tenth', () => {
    expect(joinWaitSeconds(6)).toBe(10);
    expect(joinWaitSeconds(7)).toBe(20);
    expect(joinWaitSeconds(8)).toBe(30);
    expect(joinWaitSeconds(9)).toBe(40);
    expect(joinWaitSeconds(10)).toBe(50);
  });

  it('doubles from the eleventh', () => {
    expect(joinWaitSeconds(11)).toBe(100);
    expect(joinWaitSeconds(12)).toBe(200);
    expect(joinWaitSeconds(13)).toBe(400);
    expect(joinWaitSeconds(14)).toBe(800);
  });

  it('never goes down as the wrong count climbs', () => {
    for (let wrong = 1; wrong <= 30; wrong++) expect(joinWaitSeconds(wrong)).toBeGreaterThanOrEqual(joinWaitSeconds(wrong - 1));
  });

  it('soon grows past a room\u2019s three-hour life, so a 3-digit password cannot be brute-forced', () => {
    // 1000 possible passwords; by the time an address has tried this many, one more wait already exceeds 180 minutes.
    expect(joinWaitSeconds(18)).toBeGreaterThan(180 * 60);
  });
});
