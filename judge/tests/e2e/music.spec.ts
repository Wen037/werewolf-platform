import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

type Sound = { rounds: number[]; stopped: number };

/** A tone with a second of silence at both ends. MUSIC=file.mp3 tries a real file. */
function tone(seconds: number): Buffer {
  const rate = 8000;
  const wav = Buffer.alloc(44 + (seconds + 2) * rate, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < seconds * rate; i++) wav[44 + rate + i] = 128 + Math.round(60 * Math.cos(i / 3));
  return wav;
}

test('the site’s music or the host’s own plays only at night, and a file stays on the device', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const sound: Sound = { rounds: [], stopped: 0 };
    Object.assign(window, { sound });
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) sound.rounds.push(this.loopEnd - this.loopStart);
      start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.loop) sound.stopped++;
      stop.apply(this, args);
    };
  });
  const sound = () => page.evaluate(() => (window as unknown as { sound: Sound }).sound);
  const uploads: string[] = [];
  page.on('request', (r) => { if ((r.postDataBuffer()?.length ?? 0) > 5000) uploads.push(r.url()); });

  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '打开声音' }).click();
  const sheet = page.getByRole('dialog');
  const picker = sheet.locator('input[type=file]');
  await expect(sheet.getByText('网站自带的音乐', { exact: true })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/music-none.png` });

  await picker.setInputFiles({ name: '坏的.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not music') });
  await expect(sheet.getByRole('alert')).toHaveText(/放不了/);
  const real = process.env.MUSIC;
  await picker.setInputFiles({ name: '我的音乐.mp3', mimeType: 'audio/mpeg', buffer: real ? readFileSync(real) : tone(10) });
  await expect(sheet.getByText('我的音乐.mp3')).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveCount(0);

  // It plays at once to try it, without the silence and with the end blended into the start.
  await expect.poll(async () => (await sound()).rounds.length).toBe(1);
  if (!real) expect((await sound()).rounds[0]).toBeCloseTo(9.4, 1);
  await sheet.getByText('我的音乐.mp3').scrollIntoViewIfNeeded();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/music.png` });
  await sheet.getByRole('button', { name: '关闭' }).last().click();
  await expect.poll(async () => (await sound()).stopped).toBe(1);

  // It is still there after the page is opened again.
  await page.reload();
  await page.getByRole('button', { name: '打开声音' }).click();
  await expect(sheet.getByText('我的音乐.mp3')).toBeVisible();
  // Turning it on plays a short piece, also before the voice is on.
  const use = sheet.getByRole('button', { name: '使用BGM' });
  await expect(use).toHaveAttribute('aria-pressed', 'true');
  await use.click();
  await expect(use).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.getByLabel('音乐音量')).toHaveCount(0);
  expect((await sound()).rounds).toEqual([]);
  await use.click();
  await expect(use).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await sound()).rounds.length).toBe(1);
  await expect.poll(async () => (await sound()).stopped, { timeout: 15_000 }).toBe(1);
  await sheet.getByRole('button', { name: '打开声音' }).click();
  await sheet.getByRole('button', { name: '关闭' }).last().click();

  await page.getByRole('button', { name: '开始游戏' }).click();
  const next = page.getByRole('button', { name: '下一步' });
  await expect(next).toBeVisible();
  expect(await sound()).toMatchObject({ rounds: [expect.any(Number)], stopped: 1 });
  // Night falls: one start, which lasts through every step until the day.
  for (let i = 0; i < 60 && (await sound()).stopped < 2; i++) {
    await next.click();
    await page.waitForTimeout(300);
  }
  const heard = await sound();
  expect([heard.rounds.length, heard.stopped]).toEqual([2, 2]);
  expect(uploads).toEqual([]);

  // Without a file of their own, the site's music plays.
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '打开声音' }).click();
  await sheet.getByRole('button', { name: '用回网站自带的音乐' }).click();
  await expect(sheet.getByText('网站自带的音乐', { exact: true })).toBeVisible();
  // A new volume is heard at once.
  await sheet.getByLabel('音乐音量').fill('70');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/music-use.png` });
  await expect.poll(async () => Math.round((await sound()).rounds[0] ?? 0)).toBe(89);
});
