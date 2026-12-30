import { expect, test } from '@playwright/test';
import { openRoom, stepper, tapNext } from './helpers.ts';

test('a newcomer sees what to tap next, and can turn that off', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '天黑，请闭眼。' })).toBeVisible();
  await expect(page.getByRole('link', { name: '创建房间' })).toHaveAttribute('data-hint');
  await openRoom(page);
  await expect(page.getByText('点闪光的空位坐下')).toBeVisible();
  await expect(page.locator('main [data-open]')).toHaveCount(12);
  await page.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(page.getByRole('button', { name: '打开声音' })).toHaveAttribute('data-hint');
  await expect(page.locator('main [data-open]')).toHaveCount(0);

  const glow = () => page.getByRole('button', { name: '打开声音' }).evaluate((el) => getComputedStyle(el, '::before').animationName);
  expect(await glow()).toBe('hint');
  await page.getByRole('button', { name: '新手引导：开' }).click();
  expect(await glow()).toBe('none');
  await page.reload();
  await expect(page.getByRole('button', { name: '新手引导：关' })).toBeVisible();
});

test('the tips number the steps before a game, and tick off what is done', async ({ page }) => {
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('12 / 12 人')).toHaveCSS('color', 'rgb(79, 208, 143)');
  const lit = page.locator('main :is([data-hint], [data-glow])');
  const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
  await expect(lit).toHaveText(['打开声音', '房间设置', '开始游戏']);
  // Nobody to share a test room with.
  await expect(page.getByText(/^第.步/)).toHaveText(['第1步', '第2步', '第3步']);
  // The glow comes and goes, so the picture waits until it is bright.
  await page.waitForTimeout(process.env.SHOTS ? 1300 : 0);
  await shot('start-1');
  await lit.first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('用自己的音乐', { exact: true })).toBeVisible();
  await shot('start-voice');
  const green = 'rgb(79, 208, 143)';
  await expect(sheet.getByText('声音：关着')).toHaveCSS('color', 'rgb(245, 243, 249)');
  await sheet.getByRole('button', { name: '打开声音' }).click();
  await expect(sheet.getByRole('status').getByText('开着')).toHaveCSS('color', green);
  const music = sheet.getByRole('button', { name: 'BGM 已启用' });
  await expect(music).toHaveCSS('background-image', new RegExp(green.replace(/[()]/g, '\\$&')));
  await shot('start-voice-on');
  await music.click();
  await expect(sheet.getByRole('button', { name: 'BGM 已关闭' })).not.toHaveCSS('background-image', /79, 208, 143/);
  await sheet.getByRole('button', { name: '关闭' }).last().click();
  await expect(lit).toHaveText(['房间设置', '开始游戏']);
  await lit.first().click();
  await sheet.getByRole('button', { name: '好了' }).click();
  await expect(lit).toHaveText(['开始游戏']);
  await expect(page.getByText(/^第.步/)).toHaveText(['第1步 ✓', '第2步 ✓', '第3步']);
  await shot('start-3');
});

test('in a real room sharing is the third step', async ({ page }) => {
  const shot = async (name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(1300); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
  // The phone's own share menu, which a test cannot close.
  await page.addInitScript(() => { navigator.share = async () => {}; });
  await openRoom(page);
  await page.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(page.getByText(/^第.步/)).toHaveText(['第3步', '第1步', '第2步', '第4步']);
  const share = page.getByRole('button', { name: '分享房间链接' });
  for (const button of [share, page.getByRole('button', { name: '打开声音' })]) await expect(button).toHaveAttribute('data-hint');
  await expect(page.getByRole('button', { name: '房间设置' })).toHaveAttribute('data-glow');
  await expect(page.getByText('1 / 12 人')).toHaveCSS('color', 'rgb(245, 243, 249)');
  for (const [width, height] of [[412, 732], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await shot(`real-${width}`);
  }
  await share.click();
  await expect(share).not.toHaveAttribute('data-hint');
  await expect(page.getByText('第3步 ✓')).toBeVisible();
  await page.getByRole('button', { name: '新手引导：开' }).click();
  await expect(page.getByText(/^第.步/)).toHaveCount(0);
});

test('the room settings glow until the host has opened them, and hold the rule for the mimicked Guard', async ({ page }) => {
  // Also for a host who has turned the tips off.
  await page.addInitScript(() => localStorage.setItem('guide', 'off'));
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('radio', { name: /^魔镜少女/ }).check({ force: true });
  await page.getByRole('button', { name: '开测试房间' }).click();
  const settings = page.getByRole('button', { name: '房间设置' });
  await expect(settings).toHaveAttribute('data-glow');
  await expect(page.getByText('每步秒数、发言顺序、机械守卫')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/1.png` });
  await settings.click();
  const rule = (name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true });
  await expect(rule('盾毒')).toHaveAttribute('aria-pressed', 'true');
  await rule('弹毒').click();
  await expect(rule('弹毒')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('已保存')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/2.png` });
  await page.getByRole('button', { name: '好了' }).click();
  await expect(settings).not.toHaveAttribute('data-glow');
  await expect(page.getByText('毒弹回去，下毒的人出局')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/3.png` });
  await page.reload();
  await expect(page.getByText('毒弹回去，下毒的人出局')).toBeVisible();
  await expect(settings).not.toHaveAttribute('data-glow');
});

test('the host goes back a step by day, and the record says so', async ({ page }) => {
  test.setTimeout(120_000);
  const next = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByText('手指按住卡片看身份')).toBeVisible();
  const vote = page.getByRole('heading', { level: 1, name: '放逐投票' });
  while (!(await vote.isVisible())) await next();
  // At the top, where the host sees it without scrolling.
  expect((await page.getByRole('button', { name: '退回上一步' }).boundingBox())!.y).toBeLessThan(300);
  await page.getByRole('button', { name: '退回上一步' }).click();
  const ask = page.getByRole('dialog');
  await expect(ask.getByRole('heading')).toHaveText('退回到「白天发言」？');
  await ask.getByRole('button', { name: '退回上一步' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('log').getByText('房主退回到「白天发言」，从这里重新来。')).toBeVisible();
  await expect(page.getByRole('button', { name: '下一阶段' })).toHaveAttribute('data-glow');
});

for (const tips of ['on', 'off']) test(`at night whoever acts is told when to close their eyes, and every phone has a line, tips ${tips}`, async ({ page }) => {
  await page.addInitScript((set) => localStorage.setItem('guide', set), tips);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const acting = seats.getByRole('button', { name: /正在行动/ });
  const line = page.getByRole('main').getByRole('status');
  await expect(async () => {
    if (!(await acting.count())) await tapNext(page, { timeout: 1000 });
    await expect(acting.first()).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 20_000 });
  await acting.first().click();
  await expect(line).toHaveText('倒数到 1 时请闭眼！');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shut-${tips}.png` });
  const height = (await line.boundingBox())!.height;
  await seats.getByRole('button').filter({ hasNotText: '正在行动' }).first().click();
  await expect(line).toHaveText('闭眼听，叫到你的角色再睁眼');
  expect((await line.boundingBox())!.height).toBe(height);
});

test('by day whatever can be tapped now glows, also with the hints off', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('guide', 'off'));
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const main = page.getByRole('main');
  const to = async (name: RegExp) => {
    for (let i = 0; i < 60 && !(await main.getByRole('heading', { name }).count()); i++) await step();
  };
  const light = (name: string) => page.getByRole('button', { name, exact: true }).evaluate((el) => getComputedStyle(el, '::before').boxShadow);
  await to(/竞选警长/);
  expect(await light('上警')).toContain('rgb(255, 210, 122)');
  expect(await light('不上警')).toContain('rgb(255, 210, 122)');
  expect(await light('技能')).toBe('none');
  await main.getByRole('button', { name: '上警', exact: true }).click();
  await expect(main.locator('[data-glow]')).toHaveCount(0);
  // The simulated players run by chance. If none did, the only candidate would be elected at once, without a last call.
  const seats = page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button');
  await seats.nth(1).click();
  await main.getByRole('button', { name: '上警', exact: true }).click();
  await seats.nth(0).click();
  await to(/退水自爆环节/);
  expect(await light('技能')).toContain('rgb(255, 210, 122)');
});

test('no line of help at night wraps, even on the smallest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const wide = await page.evaluate(async () => {
    const { texts } = await import(/* @vite-ignore */ '/src/i18n.tsx' as string);
    const p = document.createElement('p');
    p.style.cssText = 'position:fixed;font-size:15px;white-space:nowrap';
    document.body.append(p);
    return Object.values(texts as Record<string, { nightTips: Record<string, string | string[]> }>).flatMap((t) => Object.values(t.nightTips).flat()).filter((line) => {
      p.textContent = line;
      return p.getBoundingClientRect().width > 280;
    });
  });
  expect(wide).toEqual([]);
});

test('the steps before a game show in a real room, also on a phone where they once turned themselves off', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => { localStorage.setItem('tips', 'off'); localStorage.setItem('tipGames', 'a b c'); });
  await openRoom(page);
  const steps = page.getByText(/^第.步/);
  await expect(steps).toHaveText(['第3步', '第1步', '第2步']);
  await page.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(steps).toHaveCount(4);
  if (process.env.SHOTS) { await page.waitForTimeout(1300); await page.screenshot({ path: `${process.env.SHOTS}/real-on.png` }); }

  // The switch fits on one line, and a host who turns the steps off is not shown them again.
  const line = async (name: string) => (await page.getByRole('button', { name }).boundingBox())!.height;
  expect(await line('新手引导：开')).toBeLessThan(50);
  await page.getByRole('button', { name: '新手引导：开' }).click();
  expect(await line('新手引导：关')).toBeLessThan(50);
  await page.reload();
  await expect(page.getByRole('button', { name: '新手引导：关' })).toBeVisible();
  await expect(steps).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/real-off.png` });
});
