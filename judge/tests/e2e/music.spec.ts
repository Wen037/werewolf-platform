import { expect, test } from '@playwright/test';

type Sound = { started: number[]; stopped: number };

test('the music plays at night on the device with the voice, and stops by day', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const sound: Sound = { started: [], stopped: 0 };
    Object.assign(window, { sound });
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer!.duration > this.loopEnd) sound.started.push(Math.round((this.loopEnd - this.loopStart) * 10) / 10);
      start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.loop) sound.stopped++;
      stop.apply(this, args);
    };
  });
  const sound = () => page.evaluate(() => (window as unknown as { sound: Sound }).sound);

  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '打开声音' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: '打开声音' }).click();
  expect((await sound()).started).toEqual([]);

  // Trying the music plays it only while the sheet is open.
  await sheet.getByRole('button', { name: '试听音乐' }).click();
  await expect.poll(async () => (await sound()).started).toEqual([173.3]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/music.png` });
  await sheet.getByRole('button', { name: '关闭' }).last().click();
  await expect.poll(async () => (await sound()).stopped).toBe(1);

  await page.getByRole('button', { name: '开始游戏' }).click();
  const next = page.getByRole('button', { name: '下一步' });
  await expect(next).toBeVisible();
  expect((await sound()).started).toHaveLength(1);
  // Night falls: one start, which lasts through every step until the day.
  for (let i = 0; i < 60 && (await sound()).stopped < 2; i++) {
    await next.click();
    await page.waitForTimeout(300);
  }
  expect(await sound()).toEqual({ started: [173.3, 173.3], stopped: 2 });
});
