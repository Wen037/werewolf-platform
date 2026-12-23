import { expect, test } from '@playwright/test';

type Sound = { started: number[]; stopped: number };

test('the music plays at night on the device with the voice, and stops by day', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const sound: Sound = { started: [], stopped: 0 };
    Object.assign(window, { sound });
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer!.duration > this.loopEnd) sound.started.push(Math.round((this.loopEnd - this.loopStart) * 100) / 100);
      start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.loop) sound.stopped++;
      stop.apply(this, args);
    };
  });
  const sound = () => page.evaluate(() => (window as unknown as { sound: Sound }).sound);

  // A silent stand-in as long as the real file, so the test does not depend on it.
  const wav = Buffer.alloc(44 + 194 * 8000, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  await page.route('**/music/night.mp3', (route) => route.fulfill({ contentType: 'audio/wav', body: wav }));

  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '打开声音' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: '打开声音' }).click();
  expect((await sound()).started).toEqual([]);

  // Trying the music plays it only while the sheet is open.
  await sheet.getByRole('button', { name: '试听音乐' }).click();
  await expect.poll(async () => (await sound()).started).toEqual([190.85]);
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
  expect(await sound()).toEqual({ started: [190.85, 190.85], stopped: 2 });
});
