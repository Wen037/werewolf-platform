import { expect, test, type Locator, type Page } from '@playwright/test';
import { openRoom, stepper, tapNext } from './helpers.ts';
import { headers } from './raw.ts';

const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

test('one person plays a test room from any seat, with the big screen open', async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('link', { name: /测试模式/ }).click();
  await shot(page, 'test-new');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('12 / 12')).toBeVisible();

  // Tapping a simulated player's seat moves you there.
  await page.getByRole('button', { name: '5 号，Bot 5', exact: true }).click();
  await expect(page.getByRole('button', { name: '5 号，你', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '1 号，Bot 1', exact: true })).toBeVisible();
  await shot(page, 'test-lobby');

  // Nobody else can join as a player.
  const code = page.url().match(/\/r\/(\d{4})/)![1]!;
  const password = (await page.getByText(/^密码 \d{3}/).textContent())!.match(/\d{3}/)![0];
  const join = await request.post(`/api/rooms/${code}/join`, { headers, data: { password, name: '甲', avatar: 'a1' } });
  expect(join.status()).toBe(403);

  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await popup;
  await expect(screen.getByRole('heading', { name: '人齐了' })).toBeVisible();
  await expect(screen.getByText('测试模式')).toBeVisible();

  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await expect(seats.getByRole('button')).toHaveCount(12);
  await expect(seats.getByRole('button', { pressed: true })).toHaveText(/^5 /);
  await shot(page, 'test-cards');
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
  await expect(screen.getByRole('group')).toHaveCount(0);

  // Switching shows the other phone.
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(seats.getByRole('button', { name: /预言家/ })).toHaveAttribute('aria-pressed', 'true');

  const next = page.getByRole('button', { name: '下一步' });
  const heading = screen.getByRole('heading', { level: 1 });
  const goTo = async (name: string) => {
    for (let i = 0; i < 20 && (await heading.textContent()) !== name; i++) {
      // The pause before daybreak cannot be skipped, it ends by itself.
      if (await next.isDisabled()) {
        await expect(next).toBeEnabled({ timeout: 13_000 });
        continue;
      }
      const before = await screen.locator('main').textContent();
      await tapNext(page);
      await expect.poll(async () => (await screen.locator('main').textContent()) !== before).toBe(true);
    }
    await expect(heading).toHaveText(name);
  };
  await goTo('狼人');
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  await expect(page.getByRole('form', { name: '狼队频道' })).toBeVisible();
  await shot(page, 'test-wolf');
  await shot(screen, 'test-screen');

  await goTo('预言家');
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(page.getByRole('heading', { name: '今晚查谁？' })).toBeVisible();
  const wolf = (await seats.getByRole('button', { name: /狼人/ }).first().textContent())!.match(/^\d+/)![0];
  await page.getByRole('button', { name: `${wolf} 号`, exact: true }).click();
  await page.getByRole('button', { name: '确定' }).click();
  await expect(page.getByRole('heading', { name: `${wolf} 号是狼人` })).toBeVisible();
  await shot(page, 'test-seer');

  // The rest of the game, day by day, until somebody wins. How long that takes depends on the roles, and some pauses cannot be skipped.
  const title = page.getByRole('heading', { level: 1 });
  await goTo('天亮了，竞选警长');
  await page.getByRole('button', { name: '上警', exact: true }).click();
  await expect(page.getByRole('button', { name: '上警', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '技能' }).click();
  await expect(page.getByRole('heading', { name: '现在没有可以用的技能' })).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();
  await goTo('法官公布');
  await expect(page.getByRole('log').getByText(/。$|号投 \d+ 号$/).first()).toBeVisible();
  await expect(async () => {
    // The game can end just before this tap, and then the button never opens again: look again instead of waiting for it.
    if (!(await next.isDisabled())) await tapNext(page, { timeout: 1000 });
    await expect(title).toHaveText(/胜利$/, { timeout: 100 });
  }).toPass({ timeout: 120_000, intervals: [50] });
  await expect(next).toBeDisabled();
  await expect(page.getByText('你的得分')).toBeVisible();
  await shot(page, 'test-over');
  await page.getByRole('button', { name: '重新发身份' }).click();
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
});

test('a real room refuses every test action, even from its host', async ({ page }) => {
  const { code } = await openRoom(page);
  await expect(page.getByLabel('测试模式')).toHaveCount(0);
  const replies = await page.evaluate(async (room) => {
    const { token } = JSON.parse(localStorage.getItem('ticket:phone')!);
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${room}/ws`);
    const got: { type: string; error?: string; room?: object }[] = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    await new Promise((done) => { ws.onopen = done; });
    for (const m of [{ type: 'hello', token }, { type: 'watch', seat: 2 }, { type: 'skipStage' }, { type: 'redeal' }]) ws.send(JSON.stringify(m));
    while (got.filter((m) => m.type === 'error').length < 3) await new Promise((r) => setTimeout(r, 50));
    ws.close();
    return got;
  }, code);
  expect(replies.filter((m) => m.type === 'error').map((m) => m.error)).toEqual(['badRequest', 'badRequest', 'badRequest']);
  for (const m of replies) if (m.room) expect(m.room).not.toHaveProperty('tester');
});

test('the Hidden Wolf sees whom it became, at once and on its card later', async ({ page }) => {
  // Plays through a night, and the pause before daybreak takes eight seconds by itself.
  test.setTimeout(60_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /魔镜少女 12 人/ }).check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const next = page.getByRole('button', { name: '下一步' });
  const hidden = seats.getByRole('button', { name: /觉醒隐狼/ });
  await hidden.click();
  const guard = (await seats.getByRole('button', { name: /守卫/ }).textContent())!.match(/^\d+/)![0];
  await next.click();
  await expect(page.getByRole('heading', { name: '天黑请闭眼' })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: '今晚模仿谁？' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: `${guard} 号`, exact: true }).click();
  await expect(page.locator('[data-mark=mimic]')).toBeVisible();
  await page.getByRole('button', { name: '确定' }).click();
  await expect(page.getByRole('heading', { name: `${guard} 号是守卫，你学会了` })).toBeVisible();
  await expect(page.locator('[data-known=guard]')).toBeVisible();
  await expect(page.getByRole('button', { name: `${guard} 号，守卫`, exact: true })).toBeVisible();
  await shot(page, 'mimic-done');

  // Steer the pack and the vote away from the Hidden Wolf, so that it lives to its next turn.
  const main = page.getByRole('main');
  const [eaten, exiled] = (await seats.getByRole('button', { name: /平民/ }).allTextContents()).map((x) => x.match(/^\d+/)![0]) as [string, string];
  const seat = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  const reach = async (found: Locator) => {
    for (let i = 0; i < 60 && !(await found.isVisible()); i++) {
      await step();
    }
    await expect(found).toBeVisible();
  };
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  await reach(page.getByRole('heading', { name: '今晚刀谁？' }));
  await seat(eaten).click();
  await expect(seat(eaten).locator('[data-mark=knife]')).toBeVisible();
  await hidden.click();

  // Any time of the day will do: the button is there from morning on.
  const peek = page.getByRole('button', { name: /按住看身份/ });
  await reach(peek);
  await peek.hover();
  await page.mouse.down();
  await expect(page.getByText(`你模仿了 ${guard} 号，守卫`)).toBeVisible();
  await expect(page.getByText(`模仿 ${guard} 号，守卫`, { exact: true })).toBeVisible();
  await shot(page, 'mimic-card');
  await page.mouse.up();

  // On its next turn the seat still shows the guard, and it can guard.
  await reach(page.getByRole('heading', { name: '放逐投票' }));
  await seat(exiled).click();
  await expect(main.getByText(`你已投给 ${exiled} 号`)).toBeVisible();
  await reach(page.getByRole('heading', { name: '你学了守卫，今晚守谁？' }));
  await expect(page.locator('[data-known=guard]')).toBeVisible();
  await seat(guard).click();
  await expect(page.locator('[data-mark=guard]')).toBeVisible();
  await expect(page.locator('[data-known=guard]')).toBeVisible();
  await shot(page, 'mimic-guards');
});

/** Opens a test room on the first board and plays to the wolves, switched to the first wolf. */
async function toWolves(page: Page) {
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const next = page.getByRole('button', { name: '下一步' });
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  await next.click();
  await expect(page.getByRole('heading', { name: '天黑请闭眼' })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: '今晚刀谁？' })).toBeVisible();
  const main = page.getByRole('main');
  return {
    main,
    seatsOf: async (role: string) => (await seats.getByRole('button', { name: new RegExp(role) }).allTextContents()).map((x) => x.match(/^\d+/)![0]),
    tap: (seat: string) => main.getByRole('button', { name: new RegExp(`^${seat} 号(，|$)`) }).click(),
    toWitch: async () => {
      await next.click();
      await expect(seats.getByRole('button', { name: /正在行动/ })).toHaveCount(0);
      await next.click();
      await seats.getByRole('button', { name: /女巫/ }).click();
    },
  };
}

test('the witch changes her mind without confirming, and the last choice counts', async ({ page }) => {
  const { main, seatsOf, tap, toWitch } = await toWolves(page);
  const [victim, other] = (await seatsOf('平民')) as [string, string];
  await tap(victim);
  await toWitch();
  await expect(page.getByRole('heading', { name: `今晚 ${victim} 号倒下了` })).toBeVisible();
  await expect(main.getByText('先选用哪瓶药')).toBeVisible();
  // How to do it, and when to close her eyes, at the same time.
  await expect(main.getByRole('button', { name: '毒药', exact: true })).toContainText('先点毒药，再选玩家');
  await expect(main.getByRole('status').first()).toHaveText('倒数到 1 时请闭眼！');
  await shot(page, 'witch-asks');
  await expect(main.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);
  const confirm = main.getByRole('button', { name: '确定', exact: true });
  await expect(confirm).toBeDisabled();
  const save = main.getByRole('button', { name: '解药', exact: true });

  // The antidote is only for the victim, so there is nobody to pick, and tapping someone else changes nothing.
  await save.click();
  await expect(main.getByText(`救 ${victim} 号`)).toBeVisible();
  await tap(other);
  await expect(main.getByText(`救 ${victim} 号`)).toBeVisible();
  await expect(main.getByRole('button', { name: `${victim} 号，已选`, exact: true })).toBeVisible();
  // A second tap takes it back.
  await save.click();
  await expect(main.getByText('先选用哪瓶药')).toBeVisible();

  await main.getByRole('button', { name: '不用药' }).click();
  await expect(page.getByRole('heading', { name: '不用药' })).toBeVisible();

  await save.click();
  await main.getByRole('button', { name: '毒药', exact: true }).click();
  await expect(page.getByRole('heading', { name: '今晚毒谁？' })).toBeVisible();
  await expect(main.getByText('点一个座位')).toBeVisible();
  await tap(other);
  await expect(main.getByText(`毒 ${other} 号`)).toBeVisible();
  await expect(main.getByRole('button', { name: `${other} 号，已选`, exact: true }).locator('[data-mark=poison]')).toBeVisible();
  await shot(page, 'witch-poison');

  await page.getByRole('button', { name: '记录' }).click();
  const log = page.getByRole('dialog').getByRole('listitem').filter({ hasText: '你点的' });
  await expect(log.filter({ hasText: `${other} 号` })).toHaveCount(1);
  await expect(log.filter({ hasText: '解药' })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();

  // Confirming sends it at once, and then it stands.
  await confirm.click();
  await expect(page.getByRole('heading', { name: `已毒 ${other} 号` })).toBeVisible();
  await expect(main.getByRole('button', { name: '已确定' })).toBeVisible();
  await expect(main.getByRole('button', { name: /^解药/ })).toBeDisabled();
});

test('the witch can confirm that she uses nothing', async ({ page }) => {
  const { main, seatsOf, tap, toWitch } = await toWolves(page);
  await tap((await seatsOf('平民'))[0]!);
  await toWitch();
  await main.getByRole('button', { name: '不用药' }).click();
  await main.getByRole('button', { name: '确定', exact: true }).click();
  await expect(main.getByRole('button', { name: '已确定' })).toBeVisible();
  await expect(main.getByRole('status').first()).toHaveText('已经提交，可以闭眼了');
});

test('with no victim the witch can still poison', async ({ page }) => {
  const { main, seatsOf, tap, toWitch } = await toWolves(page);
  await main.getByRole('button', { name: '空刀' }).click();
  await toWitch();
  await expect(page.getByRole('heading', { name: '今晚没有刀口' })).toBeVisible();
  await expect(main.getByRole('button', { name: '解药（今晚没有刀口）' })).toBeDisabled();
  await main.getByRole('button', { name: '毒药', exact: true }).click();
  const [target] = (await seatsOf('平民')) as [string];
  await tap(target);
  await expect(main.getByText(`毒 ${target} 号`)).toBeVisible();
});

test('a saved player gets a red bottle, only on the witch’s phone and only in her step', async ({ page }) => {
  const { main, seatsOf, tap, toWitch } = await toWolves(page);
  const [victim] = (await seatsOf('平民')) as [string];
  await tap(victim);
  await expect(main.getByRole('button', { name: `${victim} 号，刀`, exact: true }).locator('[data-mark=knife]')).toBeVisible();
  await toWitch();
  await main.getByRole('button', { name: '解药', exact: true }).click();
  await expect(main.getByRole('button', { name: `${victim} 号，已选`, exact: true }).locator('[data-mark=save]')).toBeVisible();
  await shot(page, 'witch-saved');
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: /平民/ }).last().click();
  await expect(page.getByRole('heading', { name: '天黑请闭眼' })).toBeVisible();
  await expect(main.locator('[data-mark]')).toHaveCount(0);
  await seats.getByRole('button', { name: /女巫/ }).click();
  await expect(main.locator('[data-mark=save]')).toBeVisible();
  await page.getByRole('button', { name: '下一步' }).click();
  await expect(main.locator('[data-mark]')).toHaveCount(0);
});

test('the morning follows from what was tapped: guarded and saved at once, seat dies', async ({ page }) => {
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /守卫/ }).first().check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const victim = (await seats.getByRole('button', { name: /平民/ }).first().textContent())!.match(/^\d+/)![0];
  const turn = async (role: RegExp, heading: string | RegExp) => {
    const phone = seats.getByRole('button', { name: role }).first();
    await phone.click();
    await expect(phone).toHaveAttribute('aria-pressed', 'true');
    while (!(await page.getByRole('heading', { name: heading }).isVisible())) {
      await step();
    }
  };
  const target = main.getByRole('button', { name: new RegExp(`^${victim} 号(，|$)`) });
  await turn(/守卫/, '今晚守谁？');
  await target.click();
  await expect(target.locator('[data-mark=guard]')).toBeVisible();
  await shot(page, 'guard-done');
  await turn(/狼人/, '今晚刀谁？');
  await target.click();
  await expect(target.locator('[data-mark=knife]')).toBeVisible();
  await turn(/女巫/, `今晚 ${victim} 号倒下了`);
  await main.getByRole('button', { name: '解药', exact: true }).click();
  await expect(target.locator('[data-mark=save]')).toBeVisible();

  await page.getByRole('button', { name: '记录' }).click();
  const log = page.getByRole('dialog');
  for (const text of [`守护 ${victim} 号`, `刀 ${victim} 号`, `用解药救 ${victim} 号`]) await expect(log.getByRole('listitem').filter({ hasText: text }).filter({ hasText: '你点的' })).toHaveCount(1);
  await shot(page, 'log');
  await log.getByRole('button', { name: '关闭' }).click();

  const news = page.getByText(`昨晚 ${victim} 号玩家出局。`);
  for (let i = 0; i < 25 && !(await news.first().isVisible()); i++) {
    await step();
  }
  await expect(news.first()).toBeVisible();
  await shot(page, 'news');
});

test('by day the tester runs for sheriff, votes and exiles from any seat', async ({ page }) => {
  // A whole night with its pauses, then a whole day. That takes half of the usual limit even on a fast machine.
  test.setTimeout(60_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const reach = async (found: Locator) => {
    for (let i = 0; i < 40 && !(await found.isVisible()); i++) {
      await step();
    }
    await expect(found).toBeVisible();
  };
  const as = async (seat: string) => {
    const phone = seats.getByRole('button', { name: new RegExp(`^${seat} `) });
    await phone.click();
    await expect(phone).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('header').getByText(new RegExp(`^${seat} 号`))).toBeVisible();
  };
  const vote = async (voters: string[], target: string) => {
    for (const voter of voters) {
      await as(voter);
      const seat = main.getByRole('button', { name: new RegExp(`^${target} 号(，|$)`) });
      if (!(await main.getByRole('button', { name: '弃票', exact: true }).isVisible())) continue;
      await seat.click();
      await expect(main.getByText(`你已投给 ${target} 号`)).toBeVisible();
      await main.getByRole('button', { name: '取消' }).click();
      await expect(main.getByText('你已弃票')).toBeVisible();
      await seat.click();
      await expect(main.getByText(`你已投给 ${target} 号`)).toBeVisible();
      return;
    }
    throw new Error('nobody could vote');
  };
  await expect(seats.getByRole('button')).toHaveCount(12);
  const [runner, villager, other] = (await seats.getByRole('button', { name: /平民/ }).allTextContents()).map((x) => x.match(/^\d+/)![0]) as [string, string, string];

  await reach(main.getByRole('button', { name: '上警', exact: true }));
  await as(runner);
  await main.getByRole('button', { name: '上警', exact: true }).click();
  await expect(main.getByRole('button', { name: '上警', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const seat of [villager, other]) {
    await as(seat);
    await main.getByRole('button', { name: '不上警' }).click();
    await expect(main.getByRole('button', { name: '不上警' })).toHaveAttribute('aria-pressed', 'true');
  }
  await reach(page.getByRole('heading', { name: '选谁当警长？' }).or(page.getByText(`${runner} 号当选警长。`)).first());
  if (await page.getByRole('heading', { name: '选谁当警长？' }).isVisible()) await vote([villager, other], runner);
  await reach(page.getByText(`${runner} 号当选警长。`));
  await reach(page.getByRole('heading', { name: '放逐投票' }));
  await vote([runner, other, villager], (await seats.getByRole('button', { name: /狼人/ }).first().textContent())!.match(/^\d+/)![0]);
  await shot(page, 'day-vote');
  await reach(page.getByText(/^\d+ 号被放逐出局。$/));
  await shot(page, 'day-exiled');
});

test('a player marks what the others might be, and only their own phone shows it', async ({ page }) => {
  test.setTimeout(100_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const seat = (n: number) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  await seats.getByRole('button', { name: /^1 / }).click();
  const talk = page.getByText('点座位，标记他的身份');
  await expect(async () => {
    if (!(await talk.isVisible())) await tapNext(page);
    await expect(talk).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 30_000 });

  await seat(1).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await seat(5).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: '标记 5 号' })).toBeVisible();
  await shot(page, 'mark-sheet');
  await sheet.getByRole('button', { name: '狼人', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(seat(5)).toHaveAccessibleName(/狼人$/);
  await seat(6).click();
  await sheet.getByRole('button', { name: '好人', exact: true }).click();
  await expect(seat(6)).toHaveAccessibleName(/好人$/);
  await shot(page, 'marks');

  // Another player sees nothing of it.
  await seats.getByRole('button', { name: /^2 / }).click();
  await expect(page.locator('header').getByText(/^2 号/)).toBeVisible();
  await expect(seat(5).locator('[data-guess]')).toHaveCount(0);

  await page.reload();
  await seats.getByRole('button', { name: /^1 / }).click();
  await expect(seat(5)).toHaveAccessibleName(/狼人$/);
  await seat(5).click();
  await sheet.getByRole('button', { name: '清除标记' }).click();
  await expect(seat(5).locator('[data-guess]')).toHaveCount(0);
  await expect(seat(6)).toHaveAccessibleName(/好人$/);
  // A player who is out can be marked too, also while voting.
  const gone = main.getByRole('button', { name: /^\d+ 号，(夜间|放逐)/ }).first();
  const voting = main.getByRole('button', { name: '弃票', exact: true });
  await expect(async () => {
    if (!(await gone.isVisible())) await tapNext(page);
    await expect(gone).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 30_000 });
  // Each step waits for the new stage: a click too early would skip the vote, and the next one is a whole night away.
  for (let i = 0; i < 80 && !(await voting.isVisible()); i++) {
    // Look as a villager who is still in: a player who is out, or an Idiot who was revealed, has no vote to see.
    const labels = await main.getByRole('button', { name: /^\d+ 号/ }).evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!));
    const outNow = labels.filter((x) => /夜间|放逐|自爆/.test(x)).map((x) => x.match(/^\d+/)![0]);
    const villagers = (await seats.getByRole('button', { name: /平民/ }).allTextContents()).map((x) => x.match(/^\d+/)![0]);
    const looker = villagers.find((x) => !outNow.includes(x));
    const phone = seats.getByRole('button', { name: new RegExp(`^${looker} `) });
    await phone.click();
    await expect(phone).toHaveAttribute('aria-pressed', 'true');
    // The stage may already be a vote that the last phone could not see, and going on would skip it.
    if (!(await voting.isVisible())) await step();
  }
  await expect(voting).toBeVisible();
  await expect(gone).toBeVisible();
  const out = Number((await gone.getAttribute('aria-label'))!.match(/^\d+/)![0]);
  await seat(out).click();
  await sheet.getByRole('button', { name: '女巫', exact: true }).click();
  await expect(seat(out)).toHaveAccessibleName(/女巫$/);
  await shot(page, 'mark-out');

  // It is still there at night, next to how the player left.
  for (let i = 0; i < 80 && !(await page.getByText(/^第 2 夜$/).isVisible()); i++) await step();
  await expect(seat(out)).toHaveAccessibleName(/^\d+ 号，(夜间|放逐)、女巫$/);
  await shot(page, 'mark-night');
});

test('the pack’s chat, who is out, the last call and who voted for whom', async ({ page }) => {
  test.setTimeout(90_000);
  const step = await stepper(page);
  const { main, seatsOf, tap } = await toWolves(page);
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const wolves = seats.getByRole('button', { name: /狼人/ });
  const [victim] = (await seatsOf('平民')) as [string];
  await tap(victim);
  await wolves.nth(0).click();
  const box = main.getByRole('textbox');
  await box.fill('刀他');
  // Not sent yet, so it waits here while the tester looks at another wolf.
  await wolves.nth(1).click();
  await expect(box).toHaveValue('');
  await wolves.nth(0).click();
  await expect(box).toHaveValue('刀他');
  await main.getByRole('button', { name: '发送' }).click();
  await wolves.nth(1).click();
  await expect(main.getByText('刀他')).toBeVisible();

  const reach = async (found: Locator) => {
    for (let i = 0; i < 30 && !(await found.isVisible()); i++) await step();
    await expect(found).toBeVisible();
  };
  await reach(page.getByRole('heading', { name: /^(竞选警长|天亮了，竞选警长)$/ }));
  const peek = page.getByRole('button', { name: '按住看身份' });
  const at = (await peek.boundingBox())!;
  await page.mouse.move(at.x + 5, at.y + 5);
  await page.mouse.down();
  await expect(page.getByText(/\d+ 号：刀他|你：刀他/)).toBeVisible();
  await shot(page, 'chat-record');
  await page.mouse.up();
  for (const name of [/^1 /, /^2 /, /^3 /]) {
    await seats.getByRole('button', { name }).click();
    await main.getByRole('button', { name: '上警', exact: true }).click();
    await expect(main.getByRole('button', { name: '上警', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await reach(page.getByRole('heading', { name: '退水自爆环节' }));
  await expect(main.getByRole('button', { name: '退水' })).toBeVisible();
  const record = main.getByRole('log', { name: '公共记录' });
  // Simulated players may run too.
  const ran = record.getByText(/^1、2、3( 号)?（你）.*上警。$/);
  await expect(ran).toBeVisible();
  for (const n of [1, 2, 3]) await expect(main.getByRole('button', { name: new RegExp(`^${n} 号，警上`) }).locator('[data-hand]')).toBeVisible();
  await shot(page, 'last-call');
  // The votes are random, and few of them leave the record too short to scroll. A lower box always scrolls.
  await page.addStyleTag({ content: '.record { max-height: 9rem }' });
  await reach(main.getByText(/号投 \d+ 号$/).first());
  await shot(page, 'vote-news');
  // Whoever reads further up keeps the place, also when the next stage opens, and can go back to the newest.
  await page.setViewportSize({ width: 320, height: 568 });
  const newest = main.getByRole('button', { name: /^(有新消息|回到最新)/ });
  await expect(newest).toBeHidden();
  // The smaller screen first takes the record to its end again.
  await expect.poll(() => record.evaluate((el) => el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 2)).toBe(true);
  // News that comes just as buttons appear under the record is not somebody scrolling up.
  await record.evaluate((el) => {
    (el.firstElementChild as HTMLElement).style.paddingBottom = '60px';
    el.scrollTop = el.scrollHeight;
    el.parentElement!.style.maxHeight = '6rem';
  });
  await expect.poll(() => record.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
  await expect(newest).toBeHidden();
  await record.evaluate((el) => { el.scrollTop = 0; });
  await expect(newest).toBeVisible();
  await reach(page.getByRole('heading', { name: '是否发动技能？' }));
  await expect(ran).toBeInViewport();
  await newest.click();
  await expect(newest).toBeHidden();
  expect(await record.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
  await reach(page.getByRole('heading', { name: '是否发动技能？' }));
  await shot(page, 'exit');
  await main.getByRole('button', { name: '投票记录' }).click();
  await expect(page.getByRole('dialog').getByText('第 1 天选警长').first()).toBeVisible();
  await shot(page, 'vote-record');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await reach(page.locator('header').getByText('第 2 夜'));
  // This phone may belong to the victim, or to the Seer, who had checked them.
  await expect(main.getByRole('button', { name: new RegExp(`^${victim} 号，夜间(、(好人|平民))?$`) })).toBeVisible();
  await shot(page, 'night-out');
});

test('the host ends the talk from any seat, after being told what comes next', async ({ page }) => {
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seat = page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button', { name: /^7 / });
  await seat.click();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');
  const title = page.getByRole('main').getByRole('heading', { level: 1 });
  for (let i = 0; i < 60 && !(await title.filter({ hasText: '白天发言' }).count()); i++) await step();
  await page.getByRole('button', { name: '下一阶段' }).click();
  const ask = page.getByRole('dialog');
  await expect(ask.getByRole('heading', { name: '是否进入下一阶段？' })).toBeVisible();
  await expect(ask.getByText('下一阶段：放逐投票')).toBeVisible();
  await shot(page, 'next-stage');
  await ask.getByRole('button', { name: '取消' }).click();
  await expect(title).toHaveText('白天发言');
  await page.getByRole('button', { name: '下一阶段' }).click();
  await ask.getByRole('button', { name: '确定' }).click();
  await expect(title).toHaveText('放逐投票');
});

test('the Masked Wolf reads the answer in the middle, then is asked for the mask', async ({ page }) => {
  test.setTimeout(60_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByText(/舞/).first().click();
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const button = (name: string | RegExp) => main.getByRole('button', { name, exact: true });
  const reach = async (found: Locator) => {
    for (let i = 0; i < 80 && !(await found.isVisible()); i++) await step();
    await expect(found).toBeVisible();
  };
  await expect(seats.getByRole('button', { name: /假面/ })).toBeVisible();
  // Steer the kill and the vote away from the Masked Wolf, so that it lives to the second night.
  const [eaten, exiled] = (await seats.getByRole('button', { name: /平民/ }).allTextContents()).map((x) => x.match(/^\d+/)![0]) as [string, string];
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  await reach(page.getByRole('heading', { name: '今晚刀谁？' }));
  await button(`${eaten} 号`).click();
  await expect(button(`${eaten} 号，刀`)).toBeVisible();
  await seats.getByRole('button', { name: /假面/ }).click();
  await reach(page.getByRole('heading', { name: '放逐投票' }));
  await main.getByRole('button', { name: new RegExp(`^${exiled} 号(，|$)`) }).click();
  await expect(main.getByText(`你已投给 ${exiled} 号`)).toBeVisible();
  await reach(button('查舞池'));

  await expect(main.getByRole('timer', { name: '还剩 20 秒' })).toBeVisible();
  await button('查舞池').click();
  // Seats without a note can be chosen.
  const free = button(/^\d+ 号$/);
  const first = (await free.first().getAttribute('aria-label'))!;
  await free.first().click();
  await button('确定').click();
  const answer = main.locator('strong').filter({ hasText: new RegExp(`^${first}(不)?在舞池$`) });
  await expect(answer).toBeVisible();
  await expect(main.getByText('请选择一名玩家给予面具')).toBeVisible();
  await shot(page, 'mask-ask');
  const second = (await free.last().getAttribute('aria-label'))!;
  await free.last().click();
  await expect(main.getByText(`面具给 ${second}`)).toBeVisible();
  await expect(answer).toBeVisible();
  await shot(page, 'mask-given');
});

test('the wolves see which wolf each of them is, at night and on their own card by day', async ({ page }) => {
  test.setTimeout(60_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByText(/梦魇/).first().click();
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const big = (await seats.getByRole('button', { name: /梦魇/ }).textContent())!.match(/^\d+/)![0];
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  const seat = main.getByRole('button', { name: `${big} 号，梦魇`, exact: true });
  for (let i = 0; i < 20 && !(await seat.isVisible()); i++) await step();
  await expect(seat).toBeVisible();
  await expect(main.getByRole('button', { name: /^\d+ 号，狼人$/ })).toHaveCount(2);
  await shot(page, 'pack-roles');
  const card = page.getByRole('button', { name: '按住看身份' });
  for (let i = 0; i < 40 && !(await card.isVisible()); i++) await step();
  // Others can look at the phone by day, so nothing on the seats tells who the wolves are until the button is held.
  await expect(main.locator('[data-known]')).toHaveCount(0);
  await card.hover();
  await page.mouse.down();
  await expect(page.getByText(new RegExp(`狼队：.*${big} 号梦魇`))).toBeVisible();
  await expect(main.locator('[data-known]')).toHaveCount(4);
  await expect(main.locator('[data-known=nightmare]')).toBeVisible();
  await shot(page, 'pack-roles-day');
  await page.mouse.up();
  await expect(main.locator('[data-known]')).toHaveCount(0);
});

test('exit goes to the front page from any point, and the game can be opened again', async ({ page }) => {
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  const bar = page.getByRole('complementary');
  const exit = bar.getByRole('link', { name: '退出' });
  await exit.click();
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: /回到房间/ }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button')).toHaveCount(12);
  // Every button in the bar fits, also on a small phone and in English.
  for (const lang of ['zh', 'en']) {
    for (const width of [320, 360, 390, 1280]) {
      await page.setViewportSize({ width, height: 640 });
      let end = 0;
      for (const b of await bar.locator('div').first().locator('a, button').all()) {
        const box = (await b.boundingBox())!;
        expect(box.x, `${lang} ${width}`).toBeGreaterThanOrEqual(end);
        end = box.x + box.width;
      }
      expect(end, `${lang} ${width}`).toBeLessThanOrEqual(width);
      await shot(page, `exit-${lang}-${width}`);
    }
    if (lang === 'zh') await page.getByRole('button', { name: 'Switch to English' }).or(page.getByText('EN', { exact: true })).first().click();
  }
  await bar.getByRole('link', { name: 'Exit' }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: /Back to room/ }).click();
  await expect(page.getByRole('group', { name: 'Whose phone to show' }).getByRole('button')).toHaveCount(12);
});
