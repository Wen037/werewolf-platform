import { expect, test, type Locator } from '@playwright/test';
import { stepper } from './helpers.ts';

/** Set SHOTS to a folder to keep pictures of the screens on the way. */
const shots = process.env.SHOTS;

/** Shows another player's phone. Whatever is tapped before it is there goes to the phone of before, and what that opens closes again. */
async function showPhone(seat: Locator) {
  await seat.click();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');
}

test('the roles for custom boards are picked, act at night and by day', async ({ page }) => {
  test.setTimeout(120_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  for (let i = 9; i < 12; i++) await page.getByRole('button', { name: '人数增加' }).click();
  const pick = (name: string) => page.getByRole('button', { name, exact: true }).click();
  for (const name of ['预言家', '女巫', '猎人', '觉醒白狼王', '白狼王', '觉醒守卫', '乌鸦', '子狐', '河豚', '羊驼', '咒狐']) {
    const on = await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
    if (!(on === 'true' && name === '预言家')) await pick(name);
  }
  await expect(page.getByRole('region', { name: '第三方' })).toContainText('有一方获胜时你还在场');
  await page.getByRole('region', { name: '第三方' }).scrollIntoViewIfNeeded();
  await shot('1-pick');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText(/自定义 3 狼 5 神 3 民 1 第三方/)).toBeVisible();
  await page.getByRole('button', { name: '板子说明' }).first().click();
  await page.getByRole('dialog').getByRole('heading', { name: '河豚' }).scrollIntoViewIfNeeded();
  await shot('2-guide');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();

  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = (role: string) => showPhone(seats.getByRole('button', { name: new RegExp(`\\d+ ?号?.*${role}`) }).first());
  const seatOf = async (role: string) => (await seats.getByRole('button', { name: new RegExp(role) }).first().textContent())!.match(/\d+/)![0];
  const on = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  const to = async (name: string | RegExp) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 60 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  const fish = await seatOf('河豚');
  await watch('乌鸦');
  await to('今晚诅咒谁？');
  await on(fish).click();
  await expect(main.getByText('已选').first()).toBeVisible();
  await shot('3-crow');

  // The pack goes with the tester's wolf, so none of the players who act later is gone.
  await watch('白狼王');
  await to('今晚刀谁？');
  await on(await seatOf('羊驼')).click();
  await step();

  await to('白天发言');
  await watch('觉醒白狼王');
  await page.getByRole('button', { name: '技能', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('他马上出局，不公开身份，可以选自己');
  await shot('4-induce');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await watch('觉醒守卫');
  await page.getByRole('button', { name: '技能', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: `${await seatOf('乌鸦')} 号`, exact: true }).click();
  await sheet.getByRole('button', { name: '守护' }).click();
  await page.getByRole('button', { name: '技能', exact: true }).click();
  await expect(sheet).toContainText('今天守着');
  await sheet.getByRole('button', { name: '关闭' }).click();

  await to('放逐投票');
  await watch('乌鸦');
  await on(fish).click();
  await expect(main.getByText(`你已投给 ${fish} 号`)).toBeVisible();
  await step();
  await expect(main.locator('[data-extra]').first()).toHaveText('+1');
  await expect(main.locator('[data-extra] [data-crow]').first()).toBeVisible();
  await shot('5-votes');
  await to('天黑前，要用技能吗？');
  await watch('河豚');
  await shot('6-dusk');
  await main.getByRole('button', { name: '技能', exact: true }).click();
  await shot('7-sting');
  await sheet.getByRole('button', { name: '翻牌' }).click();
  await expect(main.getByText(/翻牌，是河豚/).first()).toBeVisible();
  await shot('8-news');
});

test('a guarded wolf cannot self-destruct, and a player who is blown up stays unknown', async ({ page }) => {
  test.setTimeout(120_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  for (const name of ['女巫', '猎人', '觉醒白狼王', '觉醒守卫']) {
    const role = page.getByRole('button', { name, exact: true });
    if ((await role.getAttribute('aria-pressed')) !== 'true') await role.click();
  }
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await popup;
  await screen.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = (role: string) => showPhone(seats.getByRole('button', { name: new RegExp(role) }).first());
  const seatOf = async (role: string) => (await seats.getByRole('button', { name: new RegExp(role) }).first().textContent())!.match(/\d+/)![0];
  const sheet = page.getByRole('dialog');
  const use = async (role: string, skill: string, seat?: string) => {
    await watch(role);
    await page.getByRole('button', { name: '技能', exact: true }).click();
    if (seat) await sheet.getByRole('button', { name: `${seat} 号`, exact: true }).click();
    await sheet.getByRole('button', { name: skill, exact: true }).click();
  };
  await watch(' 狼人');
  for (let i = 0; i < 60 && !(await main.getByRole('heading', { name: '今晚刀谁？' }).count()); i++) await step();
  await main.getByRole('button', { name: new RegExp(`^${await seatOf('平民')} 号(，|$)`) }).click();
  for (let i = 0; i < 60 && !(await main.getByRole('heading', { name: '白天发言' }).count()); i++) await step();
  const wolf = await seatOf(' 狼人');
  await use('觉醒守卫', '守护', wolf);
  await use(' 狼人', '自爆');
  await expect(main.locator('[data-shield]')).toHaveCount(1);
  await watch('猎人');
  if (shots) await page.screenshot({ path: `${shots}/21-shield.png` });
  if (shots) await screen.screenshot({ path: `${shots}/22-shield-screen.png` });
  for (let i = 0; i < 10 && !(await main.getByRole('heading', { name: '白天发言' }).count()); i++) await step();
  await expect(main.locator('[data-shield]')).toHaveCount(1);
  await use('觉醒白狼王', '引爆', await seatOf('女巫'));
  await watch('猎人');
  await expect(main.locator('[data-way="blown"]')).toHaveCount(1);
  await expect(main.getByText('被引爆').first()).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/23-blown.png` });

  // The one who was blown up takes somebody along. Only on that phone are the seats bright, and a tap there chooses.
  const blown = await seatOf('女巫');
  const target = await seatOf(' 狼人');
  const on = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  await watch('女巫');
  for (let i = 0; i < 5 && !(await main.getByRole('heading', { name: `${blown} 号是否发动技能？` }).count()); i++) await step();
  await watch('觉醒白狼王');
  await expect(main.getByText('请等待')).toBeVisible();
  await expect(main.locator('[data-open]')).toHaveCount(0);
  await on(target).click();
  await expect(sheet).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/24-others-wait.png` });
  await watch('女巫');
  await expect(main.locator('[data-open]').first()).toBeAttached();
  await on(target).click();
  await expect(main.getByText('已选', { exact: true })).toBeVisible();
  await expect(sheet).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/25-takes.png` });
  await main.getByRole('button', { name: '确定' }).click();
  await expect(main.getByText(`${blown} 号（你）带走了 ${target} 号。`)).toBeVisible();
});

test('the night is announced after the talk, and a vote can be undone', async ({ page }) => {
  test.setTimeout(120_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  for (let i = 9; i < 12; i++) await page.getByRole('button', { name: '人数增加' }).click();
  for (const name of ['预言家', '女巫', '猎人', '蚀时狼妃', '狼鸦之爪', '定序王子', '炼金魔女']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  }
  await shot('11-pick');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();

  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const sheet = page.getByRole('dialog');
  const watch = (role: string) => showPhone(seats.getByRole('button', { name: new RegExp(role) }).first());
  const seatOf = async (role: string) => (await seats.getByRole('button', { name: new RegExp(role) }).first().textContent())!.match(/\d+/)![0];
  const on = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  const to = async (name: string | RegExp) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 60 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  const three = await Promise.all(['平民', '预言家', '猎人'].map(seatOf));
  await watch('蚀时狼妃');
  await to('今晚封锁谁？');
  await shot('12-eclipse');
  await watch('炼金魔女');
  await to('今晚圈哪三个人？');
  for (const n of three) await on(n).click();
  await shot('13-mist');
  await watch('蚀时狼妃');
  await to('今晚刀谁？');
  await expect(main.getByText(/未明之雾：今晚必须刀/)).toBeVisible();
  await expect(main.getByRole('button', { name: '空刀' })).toHaveCount(0);
  await on(three[0]!).click();
  await shot('14-pack');

  await to('白天发言');
  await expect(page.getByText('昨晚是平安夜')).toHaveCount(0);
  await to('公布昨夜前，要用技能吗？');
  await watch('炼金魔女');
  await main.getByRole('button', { name: '技能', exact: true }).click();
  await expect(sheet).toContainText(`昨晚 ${three[0]} 号中刀`);
  await sheet.getByRole('button', { name: `${three[0]} 号` }).click();
  await shot('15-snake');
  await sheet.getByRole('button', { name: '法老之蛇' }).click();
  await step();
  await expect(main.getByText('昨晚是平安夜').first()).toBeVisible();

  await to('放逐投票');
  await watch('猎人');
  await on(three[1]!).click();
  await to('要重投吗？');
  await watch('定序王子');
  await main.getByRole('button', { name: '技能', exact: true }).click();
  await shot('16-rewind');
  await sheet.getByRole('button', { name: '翻牌重投' }).click();
  await expect(main.getByText(/翻牌，是定序王子/).first()).toBeVisible();
  await to(`请 ${await seatOf('定序王子')} 号发言`);
  await shot('17-plea');
  await to('放逐投票');
  await page.getByRole('button', { name: '投票记录' }).click();
  await expect(sheet).toContainText('放逐投票（作废）');
});

test('a Hidden Wolf who mimics the Magician swaps two seats the next night', async ({ page }) => {
  test.setTimeout(120_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  for (const name of ['女巫', '猎人', '魔术师', '觉醒隐狼']) {
    const role = page.getByRole('button', { name, exact: true });
    if ((await role.getAttribute('aria-pressed')) !== 'true') await role.click();
  }
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = (role: string) => showPhone(seats.getByRole('button', { name: new RegExp(role) }).first());
  const all = async (role: string) => {
    const buttons = seats.getByRole('button', { name: new RegExp(role) });
    // Reading a list does not wait, and the roles take a moment to arrive.
    await expect(buttons.first()).toBeVisible();
    return (await buttons.allTextContents()).map((x) => x.match(/\d+/)![0]);
  };
  const on = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  const to = async (name: string) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 90 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  const [magician] = await all('魔术师');
  const [eaten, left] = await all('平民');
  const [exiled] = await all('猎人');
  await watch('觉醒隐狼');
  await to('今晚模仿谁？');
  await on(magician!).click();
  await page.getByRole('button', { name: '确定' }).click();
  await expect(page.getByRole('heading', { name: `${magician} 号是魔术师，你学会了` })).toBeVisible();
  await watch(' 狼人');
  await to('今晚刀谁？');
  await on(eaten!).click();
  await watch('觉醒隐狼');
  await to('放逐投票');
  await on(exiled!).click();
  await to('你学了魔术师，今晚换哪两个人？');
  await on(magician!).click();
  await on(left!).click();
  if (shots) await page.screenshot({ path: `${shots}/26-mimic.png` });
  await expect(main.getByText(/已选/).first()).toBeVisible();
});

test('the Bear is heard at daybreak, before the election', async ({ page }) => {
  test.setTimeout(120_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  const bear = page.getByRole('button', { name: '熊', exact: true });
  await bear.click();
  await expect(bear).toHaveAttribute('aria-pressed', 'true');
  await bear.scrollIntoViewIfNeeded();
  await shot('bear-1-pick');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  // The page before this one has the same button.
  await expect(page.getByText('人齐了', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '板子说明' }).first().click();
  await page.getByRole('dialog').getByRole('heading', { name: '熊', exact: true }).scrollIntoViewIfNeeded();
  await shot('bear-2-guide');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await showPhone(page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button', { name: /熊/ }).first());
  await shot('bear-3-card');
  const main = page.getByRole('main');
  const roar = main.getByText(/^熊(没有咆哮|咆哮了)。$/).first();
  for (let i = 0; i < 60 && !(await roar.count()); i++) await step();
  await expect(roar).toBeVisible();
  await expect(main.getByRole('heading', { name: /竞选警长/ })).toHaveCount(0);
  await shot('bear-4-news');
  await step();
  await expect(main.getByRole('heading', { name: /竞选警长/ })).toBeVisible();
});
