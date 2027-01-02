import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { openRoom, stepper } from './helpers.ts';
import { rawTable, takeOver } from './raw.ts';

/** Counts the recordings that start to play, and the lines that the device reads out itself. */
async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const sounds = { recorded: 0, lines: 0, starts: [] as number[], seconds: 0, readAloud: [] as string[] };
    Object.assign(window, { sounds });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      sounds.recorded += 1;
      // The music plays in a loop, the judge does not.
      if (!this.loop) sounds.lines += 1;
      sounds.starts.push(performance.now());
      sounds.seconds += this.buffer?.duration ?? 0;
      return start.apply(this, args);
    };
    window.speechSynthesis.speak = (words) => void sounds.readAloud.push(words.text);
  });
  return () => page.evaluate(() => (window as unknown as { sounds: { recorded: number; lines: number; starts: number[]; seconds: number; readAloud: string[] } }).sounds);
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
  const pause = page.getByRole('heading', { name: '请所有玩家整理表情' });
  let before = 0;
  for (let i = 0; i < 40 && !(await pause.isVisible()); i++) {
    before = (await sounds()).recorded;
    await step();
  }
  await expect(pause).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dawn-pause.png` });
  await expect(page.getByRole('button', { name: '下一步' })).toBeDisabled();
  for (const n of [3, 2, 1]) await expect(page.getByRole('timer', { name: `剩 ${n} 秒` })).toBeVisible({ timeout: 7_000 });
  await expect(pause).toHaveCount(0);
  // "请所有玩家整理表情。" and three numbers.
  expect((await sounds()).recorded).toBeGreaterThanOrEqual(before + 4);
  expect((await sounds()).readAloud).toEqual([]);
});

test('any player can take over the voice during a game, and only one device speaks', async ({ browser, request }) => {
  test.setTimeout(60_000);
  const { code, host: rawHost, screen, phones } = await rawTable(request);
  const host = await takeOver(browser, rawHost);
  const guest = await takeOver(browser, phones[1]!);
  for (const page of [host, guest]) await page.setViewportSize({ width: 320, height: 568 });
  await Promise.all([host, guest].map((page) => page.goto(`/r/${code}`)));
  const silent = (page: Page) => page.getByRole('button', { name: '这台设备没开声音' });
  const speaking = (page: Page) => page.getByRole('button', { name: 'BGM 已启用' });
  const yes = (page: Page) => page.getByRole('dialog').getByRole('button', { name: '用这台放' });

  // The big screen speaks. The guest's phone takes over, then the host's.
  await silent(guest).click();
  await expect(guest.getByRole('dialog')).toContainText('现在放声音的那台会停下。');
  await yes(guest).click();
  await expect(speaking(guest)).toBeVisible();
  await expect.poll(() => screen.muted).toBe(1);
  await silent(host).click();
  await yes(host).click();
  await expect(speaking(host)).toBeVisible();
  await expect(silent(guest)).toBeVisible();

  // A device that comes back and still thinks it is the voice does not interrupt.
  screen.send({ type: 'sound', on: true });
  await expect.poll(() => screen.muted).toBe(2);
  await expect(speaking(host)).toBeVisible();

  // At night a sound would tell whose eyes are open, so the phone asks first.
  await host.getByRole('button', { name: '不等了，直接天黑' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '直接天黑' }).click();
  await expect(guest.getByText('第 1 夜', { exact: true })).toBeVisible();
  if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/sound-off.png` });
  if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/sound-on.png` });
  await silent(guest).click();
  await expect(guest.getByRole('dialog')).toContainText('轮到你睁眼时别换。');
  if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/sound-ask.png` });
  await guest.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  await expect(speaking(host)).toBeVisible();

  // Nobody is the voice any more: the night stops, and one tap is enough.
  await host.context().close();
  await expect(guest.getByRole('heading', { name: '法官的声音断了' })).toBeVisible({ timeout: 40_000 });
  await silent(guest).click();
  await expect(speaking(guest)).toBeVisible();
  await expect(guest.getByRole('heading', { name: '法官的声音断了' })).toHaveCount(0);
});

/** As on an iPhone after a call or another app: the sound stops, and only a tap may start it again. Until then `resume` never answers. */
async function stopSoundLikeIPhone(page: Page) {
  await page.addInitScript(() => {
    const all: AudioContext[] = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); all.push(this); } };
    const resume = Real.prototype.resume;
    let stopped = false;
    let tapped = false;
    for (const type of ['pointerup', 'click']) window.addEventListener(type, () => { tapped = true; setTimeout(() => { tapped = false; }); }, true);
    Real.prototype.resume = function () {
      if (stopped && !tapped) return new Promise(() => {});
      stopped = false;
      return resume.call(this);
    };
    Object.assign(window, { stopSound: async () => { stopped = true; await Promise.all(all.map((c) => c.suspend())); } });
  });
  return () => page.evaluate(() => (window as unknown as { stopSound: () => Promise<void> }).stopSound());
}

/** The host's phone is the voice, and nobody has confirmed their card yet. */
async function hostSpeaks(browser: Browser, request: APIRequestContext) {
  const table = await rawTable(request);
  const host = await takeOver(browser, table.host);
  const sounds = await countSounds(host);
  const stopSound = await stopSoundLikeIPhone(host);
  await host.goto(`/r/${table.code}`);
  await host.getByRole('button', { name: '这台设备没开声音' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '用这台放' }).click();
  await expect.poll(async () => (await sounds()).recorded).toBeGreaterThan(0);
  return { ...table, host, sounds, stopSound };
}

test('the host starts the night without everyone after the phone lost its sound, and the judge still calls the roles', async ({ browser, request }) => {
  const { host, sounds, stopSound, phones } = await hostSpeaks(browser, request);
  await stopSound();
  const before = (await sounds()).lines;
  await host.getByRole('button', { name: '不等了，直接天黑' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '直接天黑' }).click();
  // "天黑请闭眼", and then the first role.
  await expect.poll(async () => (await sounds()).lines, { timeout: 4_000 }).toBe(before + 1);
  await expect.poll(() => phones[1]!.room.game!.stage, { timeout: 10_000 }).toMatchObject({ part: 'act' });
  await expect.poll(async () => (await sounds()).lines, { timeout: 3_000 }).toBe(before + 2);
  expect((await sounds()).readAloud).toEqual([]);
});

test('a phone that does not get its sound back reads the line with its own voice', async ({ browser, request }) => {
  const { host, sounds, stopSound, phones } = await hostSpeaks(browser, request);
  await host.getByRole('button', { name: '准备', exact: true }).click();
  await expect.poll(() => phones[1]!.room.game!.ready).toBe(1);
  await stopSound();
  // The others confirm, so night falls without a tap on this phone.
  for (const p of phones.slice(1)) p.send({ type: 'ready' });
  await expect.poll(async () => (await sounds()).readAloud, { timeout: 4_000 }).toEqual(['天黑请闭眼。']);
});
