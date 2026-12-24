import { expect, test } from '@playwright/test';
import type { Ticket } from '../../shared/protocol.ts';
import { headers, RawPhone, takeOver } from './raw.ts';

const shots = process.env.SHOTS;

/** The unit tests play whole games. Here one takes about ten minutes, so it normally stops after the first vote. */
const whole = !!process.env.WHOLE;

test('11 people and a robot play', async ({ browser, request }) => {
  test.setTimeout(whole ? 1_200_000 : 300_000);
  const post = async (path: string, data: object) => (await (await request.post(path, { headers, data })).json()) as Ticket;
  const host = await new RawPhone(await post('/api/rooms', { board: 'classic', name: '玩家1', avatar: 'a1' })).connect();
  const { code, password } = host.room;
  const join = (data: object) => post(`/api/rooms/${code}/join`, { password, ...data });
  const guests = await Promise.all(Array.from({ length: 10 }, async (_, i) => new RawPhone(await join({ name: `玩家${i + 2}`, avatar: `a${i}` })).connect()));
  const phones = [host, ...guests];
  phones.forEach((p, i) => p.send({ type: 'sit', seat: i + 1 }));
  await expect.poll(() => host.room.seats.filter((s) => s.name).length).toBe(11);
  // Every step takes the least time there is, but the pack needs some to talk.
  for (const step of host.room.steps) host.send({ type: 'setSeconds', step, seconds: step.startsWith('wolves') ? 15 : 5 });
  await expect.poll(() => Object.entries(host.room.seconds).every(([step, s]) => s === (step.startsWith('wolves') ? 15 : 5))).toBe(true);

  // The host adds the robot by hand.
  const page = await takeOver(browser, host);
  const errors: string[] = [];
  const shot = async (p: typeof page, name: string) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 412, height: 839 });
  await page.goto(`/r/${code}`);
  await page.getByRole('button', { name: '加机器人' }).click();
  await shot(page, 'robot-add');
  await page.getByRole('group', { name: '机器人坐几号' }).getByRole('button', { name: '12 号' }).click();
  await expect(page.getByRole('button', { name: /^12 号，机器人/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '加机器人' })).toHaveCount(0);
  await shot(page, 'robot-lobby');
  const about = page.getByText('11+1 拉个机器人凑数。随机民/狼，随机投票。');
  /** Holds the robot's picture, which must not count as a tap. */
  const holdRobot = async (name: string) => {
    await page.getByRole('button', { name: /^12 号/ }).hover();
    await page.mouse.down();
    await expect(about).toBeVisible();
    await shot(page, name);
    await page.mouse.up();
    await expect(about).toHaveCount(0);
  };
  await holdRobot('robot-about');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A tap takes it out, and another one can come at once.
  await page.getByRole('button', { name: /^12 号，机器人/ }).click();
  await expect(page.getByRole('dialog')).toContainText('让机器人离开？');
  await shot(page, 'robot-out');
  await page.getByRole('button', { name: '让它离开' }).click();
  await expect(page.getByRole('button', { name: /^12 号，机器人/ })).toHaveCount(0);
  await page.getByRole('button', { name: '加机器人' }).click();
  await page.getByRole('group', { name: '机器人坐几号' }).getByRole('button', { name: '12 号' }).click();
  await expect(page.getByRole('button', { name: /^12 号，机器人/ })).toBeVisible();
  const screenTicket = await join({ screen: true });
  const sound = await new RawPhone(screenTicket, true).connect();
  await host.connect();

  // Deals again until the robot is a wolf.
  const packOf = () => phones.filter((p) => p.role() === 'wolf');
  for (let i = 0; i < 40; i++) {
    host.send({ type: 'start' });
    await expect.poll(() => phones.every((p) => p.room.game)).toBe(true);
    if (packOf().length === 3) break;
    host.send({ type: 'endGame' });
    await expect.poll(() => phones.every((p) => !p.room.game)).toBe(true);
  }
  expect(packOf()).toHaveLength(3);
  const mate = packOf()[1]!;
  const wolf = await takeOver(browser, mate);
  await mate.connect();
  await wolf.setViewportSize({ width: 412, height: 839 });
  await wolf.goto(`/r/${code}`);
  const screen = await takeOver(browser, sound, 'screen');
  await sound.connect();
  await screen.setViewportSize({ width: 1440, height: 900 });
  await screen.goto(`/screen/${code}`);

  // The robot tells the pack how to order it.
  host.send({ type: 'nightfall' });
  await expect(wolf.getByText('我是机器狼人。打「12爆」，明天我自爆。打「跟3」，明天我跟 3 号投票')).toBeVisible({ timeout: 20_000 });
  const friend = phones.find((p) => p.role() === 'villager')!.room.me.seat!;
  await wolf.getByLabel('打字商量').fill(`跟${friend}`);
  await wolf.getByRole('button', { name: '发送' }).click();
  await expect(wolf.getByText(`收到，明天跟 ${friend} 号。`)).toBeVisible();
  await shot(wolf, 'robot-chat');
  // Leaves everyone who matters here in the game.
  const prey = phones.find((p) => p.role() === 'hunter')!.room.me.seat!;
  for (const p of packOf()) p.send({ type: 'move', skill: 'wolfVote', targets: [prey] });

  const at = () => host.room.game!.at;
  for (let i = 0; host.room.game!.stage.kind !== 'over'; i++) {
    expect(i).toBeLessThan(300);
    const { game } = host.room;
    const { stage } = game!;
    const before = at();
    if (stage.kind === 'speech' && stage.day === 1) {
      // Its turn is passed over.
      expect(stage.order).not.toContain(12);
      await holdRobot('robot-about-day');
      await shot(screen, 'robot-screen');
      expect(at()).toBe(before);
    }
    if (stage.kind === 'exileVote') {
      const target = stage.candidates.find((x) => x !== 12 && x !== friend)!;
      for (const p of phones) if (stage.voters.includes(p.room.me.seat!)) p.send({ type: 'vote', target });
    }
    if (host.room.game!.next) host.send({ type: 'next' });
    await expect.poll(() => host.room.game!.stage.kind === 'over' || at() !== before, { timeout: 60_000, intervals: [50] }).toBe(true);
    if (stage.kind === 'exileVote' && stage.day === 1) {
      const { votes } = host.room.game!.votes.find((v) => v.type === 'exileVote')!;
      expect(votes[12]).toBe(votes[friend]);
      if (!whole) break;
    }
  }
  if (whole) {
    await shot(page, 'robot-over');
    expect(host.room.game!.stage.kind === 'over' && host.room.game!.stage.mvp).not.toContain(12);
  }
  expect(errors).toEqual([]);
});
