import { expect, test, type Page } from '@playwright/test';
import { openRoom, stepper } from './helpers.ts';

/** Counts the recordings that start to play, and the lines that the device reads out itself. */
async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const sounds = { recorded: 0, starts: [] as number[], seconds: 0, readAloud: [] as string[] };
    Object.assign(window, { sounds });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      sounds.recorded += 1;
      sounds.starts.push(performance.now());
      sounds.seconds += this.buffer?.duration ?? 0;
      return start.apply(this, args);
    };
    window.speechSynthesis.speak = (words) => void sounds.readAloud.push(words.text);
  });
  return () => page.evaluate(() => (window as unknown as { sounds: { recorded: number; starts: number[]; seconds: number; readAloud: string[] } }).sounds);
}
async function turnOnVoice(page: Page) {
  await page.getByRole('button', { name: '打开声音' }).click();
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

test('by day the countdown starts as soon as the question has been asked, on every screen', async ({ page }) => {
  test.setTimeout(60_000);
  const sounds = await countSounds(page);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await turnOnVoice(page);
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).last().click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const question = page.getByRole('heading', { name: '是否发动技能？' });
  // A sheriff who is out gets ten seconds more for the badge, so that question does not count.
  const fiveLeft = async () => (await question.isVisible()) && (await page.getByRole('timer', { name: '剩 5 秒' }).isVisible());
  for (let i = 0; i < 60 && !(await fiveLeft()); i++) await step();
  expect(await fiveLeft()).toBe(true);
  // The question, then five, four, three, two, one.
  const before = (await sounds()).recorded - 1;
  await expect.poll(async () => (await sounds()).recorded, { timeout: 12_000 }).toBeGreaterThanOrEqual(before + 6);
  const [asked, ...count] = (await sounds()).starts.slice(before, before + 6);
  // Without word from the voice it would be four seconds.
  expect(count[0]! - asked!).toBeLessThan(3_600);
  for (const [i, at] of count.slice(1).entries()) expect(at - count[i]!).toBeGreaterThan(700);
});

test('the pause before daybreak is heard and seen in full, however fast the tester goes on', async ({ page }) => {
  test.setTimeout(60_000);
  const sounds = await countSounds(page);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await turnOnVoice(page);
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).last().click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const pause = page.getByRole('heading', { name: '请整理表情' });
  let before = 0;
  for (let i = 0; i < 40 && !(await pause.isVisible()); i++) {
    before = (await sounds()).recorded;
    await step();
  }
  await expect(pause).toBeVisible();
  await expect(page.getByRole('button', { name: '下一步' })).toBeDisabled();
  for (const n of [5, 4, 3, 2, 1]) await expect(page.getByRole('timer', { name: `剩 ${n} 秒` })).toBeVisible({ timeout: 7_000 });
  await expect(pause).toHaveCount(0);
  // "请所有玩家整理表情。" and five numbers.
  expect((await sounds()).recorded).toBeGreaterThanOrEqual(before + 6);
  expect((await sounds()).readAloud).toEqual([]);
});
