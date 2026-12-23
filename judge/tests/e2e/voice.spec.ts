import { expect, test, type Page } from '@playwright/test';
import { openRoom } from './helpers.ts';

/** Counts the recordings that start to play, and the lines that the device reads out itself. */
async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const sounds = { recorded: 0, seconds: 0, readAloud: [] as string[] };
    Object.assign(window, { sounds });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      sounds.recorded += 1;
      sounds.seconds += this.buffer?.duration ?? 0;
      return start.apply(this, args);
    };
    window.speechSynthesis.speak = (words) => void sounds.readAloud.push(words.text);
  });
  return () => page.evaluate(() => (window as unknown as { sounds: { recorded: number; seconds: number; readAloud: string[] } }).sounds);
}
async function turnOnVoice(page: Page) {
  await page.getByRole('button', { name: '先打开声音' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '打开声音' }).click();
  await expect(page.getByText('声音：开着').first()).toBeVisible();
}

test('the judge speaks with recordings', async ({ page }) => {
  const sounds = await countSounds(page);
  await openRoom(page);
  await turnOnVoice(page);
  // "天黑请闭眼。" and "能听清楚吗？"
  await expect.poll(async () => (await sounds()).recorded).toBe(2);
  expect((await sounds()).seconds).toBeGreaterThan(2);
  expect((await sounds()).readAloud).toEqual([]);
});

test('the device reads the line itself when a recording cannot be loaded', async ({ page }) => {
  const sounds = await countSounds(page);
  await page.route('**/voice/**', (route) => route.abort());
  await openRoom(page);
  await turnOnVoice(page);
  await expect.poll(async () => (await sounds()).readAloud).toEqual(['天黑请闭眼。能听清楚吗？']);
  expect((await sounds()).recorded).toBe(0);
});
