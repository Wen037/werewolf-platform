import { expect, test, type Page } from '@playwright/test';
import { customId, findBoard } from '../../shared/boards.ts';
import { Table } from '../table.ts';

const custom = (role: string) => customId({ [role]: 1, wolf: 3, witch: 1, seer: 1, villager: 5 });
// Board, step, action, night, optional button, optional choice.
const scenarios: [string, string, string, number, string?, string?][] = [
  [customId({ wolf: 1, ravenClaw: 1, witch: 1, seer: 1, villager: 5 }), 'ravenClaw', 'ravenClaw', 1],
  ['detective', 'dog', 'bite', 2],
  ['detective', 'dog', 'check', 2],
  ['merchant', 'lucky', 'poison', 1],
  ['merchant', 'lucky', 'guard', 1],
  ['merchant', 'lucky', 'check', 1],
  ['mechArmor', 'hiddenWolf', 'poison', 2],
  ['classic', 'wolves', 'wolfVote', 1],
  ['classic', 'witch', 'save', 1, '解药'],
  [custom('pureLady'), 'pureLady', 'check', 1],
  [custom('wolfWitch'), 'wolfWitch', 'check', 1],
  [custom('gargoyle'), 'gargoyle', 'check', 1],
  ['treasure', 'mirror', 'check', 1],
  ['classic', 'witch', 'poison', 1, '毒药'],
  ['classic', 'seer', 'check', 1],
  ['classicMixed', 'lonelyGirl', 'worship', 1],
  ['wolfKing', 'guard', 'guard', 1],
  ['magician', 'magician', 'swap', 1],
  ['dreamer', 'dreamer', 'dream', 1],
  ['beauty', 'wolfBeauty', 'charm', 1],
  ['awakenedGargoyle', 'awakened', 'convert', 1],
  ['mirror', 'hiddenWolf', 'mimic', 1],
  ['mechArmor', 'armorWolf', 'mimic', 1],
  ['mechArmor', 'crow', 'curse', 1],
  ['treasure', 'treasureMaster', 'pickCard', 1, undefined, '平民'],
  ['treasure', 'poisoner', 'poison', 1],
  ['bloodMoon', 'witcher', 'hunt', 2],
  ['nightmare', 'nightmare', 'fear', 1],
  ['detective', 'phantomKing', 'cloak', 1, '顶盾'],
  ['dance', 'dancer', 'dance', 2],
  ['dance', 'masker', 'peek', 2, '查舞池'],
  ['dance', 'masker', 'mask', 2, '戴面具'],
  ['merchant', 'merchant', 'gift', 1, undefined, '查验'],
  [custom('awakenedGuard'), 'awakenedGuard', 'guard', 1],
  [custom('foxKit'), 'foxKit', 'bewitch', 2],
  [custom('alchemist'), 'alchemist', 'mist', 1],
  [custom('eclipseConsort'), 'eclipseConsort', 'eclipse', 1],
];

function reach(board: string, step: string, night: number, skill: string) {
  const t = Table.start(board, findBoard(board)!.players, 1);
  t.do('t1', { type: 'nightfall' });
  for (let i = 0; i < 120; i++) {
    const s = t.stage;
    if (s.kind === 'night' && s.part === 'act' && s.step === step && s.night === night) return t;
    if (step === 'dog' && s.kind === 'speech' && t.view(t.who('detective')).game!.me!.day?.skills.some((k) => k.skill === 'investigate')) {
      t.do(t.who('detective'), { type: 'move', skill: 'investigate', targets: [] });
    }
    if (step === 'dog' && s.kind === 'verdict') {
      const target = t.who(skill === 'bite' ? 'villager' : 'wolf');
      t.do(t.who('detective'), { type: 'move', skill: 'accuse', targets: [t.seat(target)] });
      continue;
    }
    if (s.kind === 'night' && s.part === 'act' && s.step === 'merchant' && step === 'lucky') {
      t.do(t.who('merchant'), { type: 'move', skill: 'gift', targets: [t.seat(t.who('villager'))], choice: skill });
    }
    if (s.kind === 'night' && s.part === 'act' && s.step === 'hiddenWolf' && step === 'hiddenWolf' && night === 2) {
      t.do(t.who('hiddenWolf'), { type: 'move', skill: 'mimic', targets: [t.seat(t.who('witch'))] });
    }
    if (skill === 'save' && s.kind === 'night' && s.part === 'act' && s.step === 'wolves') {
      t.do(t.who('wolf'), { type: 'move', skill: 'wolfVote', targets: [t.seat(t.who('villager'))] });
    }
    advance(t);
  }
  throw Error('Did not reach ' + step);
}

// The actual phone and worker share a fake clock. Only the WebSocket transport is replaced.
async function connect(page: Page, t: Table, token: string) {
  await page.addInitScript((token) => localStorage.setItem('ticket:phone', JSON.stringify({ code: '4821', token })), token);
  const actions: string[] = [];
  let publish = () => {};
  await page.routeWebSocket(/\/ws$/, (ws) => {
    publish = () => ws.send(JSON.stringify({ type: 'room', now: t.now, room: t.view(token) }));
    ws.onMessage((data) => {
      if (data === 'ping') return ws.send('pong');
      const action = JSON.parse(String(data));
      if (action.type === 'hello') return publish();
      if (action.type === 'choose' || action.type === 'move' || action.type === 'confirmKill') {
        t.do(token, action);
        actions.push(action.type);
        publish();
      }
      if (action.id) ws.send(JSON.stringify({ type: 'done', id: action.id }));
    });
  });
  await page.goto('/r/4821');
  await expect(page.getByRole('main')).toBeVisible();
  if (t.stage.kind === 'night') await expect(page.locator('main .btn-night').first()).toBeVisible();
  return { actions, update: () => publish() };
}

for (const [board, step, skill, night, button, option] of scenarios) {
  for (const timeout of [false, true]) test(`${board} ${step} ${skill} ${timeout ? 'timeout' : 'confirm'}`, async ({ page }) => {
    const t = reach(board, step, night, skill);
    const token = t.tokens.find((x) => t.turn(x)?.skills.some((k) => k.skill === skill))!;
    const k = t.turn(token)!.skills.find((x) => x.skill === skill)!;
    const { actions, update } = await connect(page, t, token);
    const targets = k.seats.slice(0, k.pick);
    const by = t.seat(token);
    const before = t.s.game!.state.log.length;
    const main = page.getByRole('main');
    if (!timeout) {
      for (const name of [button, option]) if (name) await main.getByRole('button', { name, exact: true }).click();
      if (skill !== 'save') for (const seat of targets) await main.getByRole('button', { name: new RegExp('^' + seat + ' 号(，|$)') }).click();
      await expect.poll(() => actions).toContain(k.team ? 'move' : 'choose');
      await main.getByRole('button', { name: '确定', exact: true }).click();
      await expect.poll(() => actions).toContain(k.team ? 'confirmKill' : 'move');
      if (!k.team) expect(t.turn(token)?.used).toContainEqual(expect.objectContaining({ skill, targets }));
    } else {
      expect(actions).toEqual([]);
      t.wait();
      update();
      expect(t.stage).toMatchObject({ kind: 'night', part: 'close' });
      t.wait();
      update();
      const events = t.s.game!.state.log.slice(before).filter((e) => e.type === skill && e.by === by);
      const mandatory = ['worship', 'dream', 'convert', 'pickCard', 'dance', 'gift'].includes(skill);
      expect(k.required).toBe(mandatory);
      expect(events).toHaveLength(mandatory ? 1 : 0);
    }
  });
}

const daySkills = [
  ['wolf', 'selfDestruct', '自爆'], ['knight', 'duel', '决斗'],
  ['detective', 'investigate', '翻牌'], ['detective', 'accuse', '指定'],
  ['whiteWolfKing', 'boomTake', '自爆带人'], ['awakenedWhiteWolfKing', 'induce', '引爆'],
  ['awakenedWhiteWolfKing', 'take', '带走'], ['awakenedGuard', 'wardByDay', '守护'],
  ['pufferfish', 'sting', '翻牌'], ['sequencePrince', 'rewind', '翻牌重投'],
  ['alchemist', 'revive', '法老之蛇'], ['hunter', 'shoot', '开枪'], ['wolfKing', 'shoot', '开枪'],
] as const;

function advance(t: Table) {
  if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
  else t.wait();
}

function daytime(role: string, skill: string) {
  const board = role === 'wolf' ? 'classic' : custom(role);
  const t = Table.start(board, findBoard(board)!.players, 1);
  t.do('t1', { type: 'nightfall' });
  const owner = t.who(role);
  const villager = t.who('villager');
  const token = skill === 'take' ? villager : owner;
  for (let i = 0; i < 90; i++) {
    const s = t.stage;
    const ability = t.view(token).game!.me!.day?.skills.find((x) => x.skill === skill);
    if (ability) return { t, token, ability };
    if (s.kind === 'night' && s.part === 'act' && s.step === 'wolves' && ['revive', 'shoot'].includes(skill)) {
      t.do(t.who('wolf'), { type: 'move', skill: 'wolfVote', targets: [t.seat(skill === 'revive' ? villager : owner)] });
    }
    if (s.kind === 'speech' && skill === 'accuse' && t.view(owner).game!.me!.day?.skills.some((k) => k.skill === 'investigate')) t.do(owner, { type: 'move', skill: 'investigate', targets: [] });
    if (s.kind === 'speech' && skill === 'take') {
      t.do(owner, { type: 'move', skill: 'induce', targets: [t.seat(villager)] });
      continue;
    }
    if (s.kind === 'exileVote' && (skill === 'sting' || skill === 'rewind')) {
      t.do(t.who('wolf'), { type: 'vote', target: t.seat(skill === 'sting' ? owner : villager) });
    }
    advance(t);
  }
  throw Error('Did not reach ' + skill);
}

for (const [role, skill, button] of daySkills) {
  for (const use of [true, false]) test(`${role} ${skill} ${use ? 'use' : 'leave unselected'}`, async ({ page }) => {
    const { t, token, ability } = daytime(role, skill);
    const { actions, update } = await connect(page, t, token);
    const main = page.getByRole('main');
    const before = t.s.game!.state.log.length;
    const task = t.stage.kind === 'exit' || t.stage.kind === 'verdict';
    if (!task) await page.getByRole('banner').getByRole('button', { name: '技能', exact: true }).click();
    if (use) {
      const target = ability.seats[0]!;
      if (task) {
        await main.getByRole('button', { name: new RegExp('^' + target + ' 号(，|$)') }).click();
        await main.getByRole('button', { name: '确定', exact: true }).click();
      } else {
        const panel = page.getByRole('dialog');
        if (ability.pick) await panel.getByRole('button', { name: target + ' 号', exact: true }).click();
        await panel.getByRole('button', { name: button, exact: true }).click();
      }
      await expect.poll(() => actions).toContain('move');
      const seat = t.seat(token);
      const event = skill === 'investigate' ? { type: 'badgeTaken', seat }
        : skill === 'sting' ? { type: skill, seat, targets: [t.seat(t.who('wolf'))] }
        : ability.pick ? { type: skill === 'boomTake' ? 'take' : skill, by: seat, target }
        : { type: skill, seat };
      expect(t.s.game!.state.log.slice(before)).toContainEqual(expect.objectContaining(event));
    } else {
      const previous = t.view(token).game!.at;
      advance(t);
      update();
      expect(actions).toEqual([]);
      expect(t.s.game!.state.log.slice(before).some((e) => e.type === skill)).toBe(false);
      expect(t.view(token).game!.at).not.toBe(previous);
    }
  });
}

test('the skill sheet of a wolf and a villager reads the same after the Detective reveals', async ({ browser }) => {
  const { t, token } = daytime('detective', 'investigate');
  t.do(token, { type: 'move', skill: 'investigate', targets: [] });
  while (t.stage.kind !== 'speech') advance(t);
  const texts: string[] = [];
  for (const role of ['wolf', 'villager']) {
    const page = await browser.newPage();
    await connect(page, t, t.who(role));
    await page.getByRole('banner').getByRole('button', { name: '技能', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('侦探已翻牌，今天不能自爆。');
    texts.push(await sheet.innerText());
    await page.close();
  }
  expect(texts[0]).toBe(texts[1]);
});

for (const use of [true, false]) {
  test(`guessRoles openEyes ${use ? 'open' : 'timeout'}`, async ({ page }) => {
    const t = Table.start('guessRoles', 9, 1);
    for (const x of t.tokens) t.do(x, { type: 'ready' });
    for (let i = 0; i < 80; i++) {
      const s = t.stage;
      if (s.kind === 'night' && s.part === 'wake' && s.step === 'witch') break;
      advance(t);
    }
    const seat = t.s.game!.state.players.find((p) => p.role === 'witch')!.seat;
    const token = 't' + seat;
    const { actions, update } = await connect(page, t, token);
    const open = page.getByRole('button', { name: '睁眼', exact: true });
    await expect(open).toBeVisible();
    if (use) {
      await open.click();
      await expect.poll(() => actions).toContain('move');
      await expect(open).toBeHidden();
      expect(t.view(token).game!.me!.opened).toMatchObject({ right: true });
    }
    t.wait();
    update();
    expect(t.turn(token)?.skills.some((k) => k.skill === 'poison') ?? false).toBe(use);
  });

  test(`dualIdentity slaughter ${use ? 'use' : 'timeout'}`, async ({ page }) => {
    const t = reach('dualIdentity', 'wolves', 1, 'slaughter');
    const token = t.tokens.find((x) => t.turn(x)?.skills.some((k) => k.skill === 'slaughter'))!;
    const { actions, update } = await connect(page, t, token);
    const button = page.getByRole('button', { name: /完杀/ });
    await expect(button).toBeVisible();
    if (use) {
      await button.click();
      await expect.poll(() => actions).toContain('choose');
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    t.wait();
    update();
    t.wait();
    expect(!!t.s.game!.state.players[t.seat(token) - 1]!.usage.slaughter).toBe(use);
  });
}

for (const step of ['hiddenWolf', 'wolves']) test(`lone wolf lets ${step} time out without a kill`, async ({ page }) => {
  const board = customId({ hiddenWolf: 1, wolf: 1, seer: 1, witch: 1, villager: 5 });
  const t = Table.start(board, 9, 1);
  t.do('t1', { type: 'nightfall' });
  t.waitFor('hiddenWolf');
  const wolf = t.who('wolf');
  const lone = t.who('hiddenWolf');
  t.do(lone, { type: 'move', skill: 'mimic', targets: [t.seat(wolf)] });
  for (let i = 0; i < 80; i++) {
    const s = t.stage;
    if (s.kind === 'night' && s.night === 2 && s.part === 'act' && s.step === step) break;
    if (s.kind === 'speech' && t.view(wolf).game!.me!.day?.skills.some((k) => k.skill === 'selfDestruct')) {
      t.do(wolf, { type: 'move', skill: 'selfDestruct', targets: [] });
    } else advance(t);
  }
  expect(t.turn(lone)!.skills.map((k) => k.skill)).toEqual([step === 'wolves' ? 'knife' : 'extraKnife']);
  const { actions, update } = await connect(page, t, lone);
  await expect(page.getByRole('heading', { name: /刀谁/ })).toBeVisible();
  t.wait();
  update();
  expect(actions).toEqual([]);
  t.waitFor('witch');
  expect(t.turn(t.who('witch'))!.knives).toEqual([]);
  expect(t.s.game!.state.players[t.seat(lone) - 1]!.usage.extraKnife).toBeUndefined();
});
