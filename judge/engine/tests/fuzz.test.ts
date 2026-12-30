// 随机对局：每个预设板子和自定义板子各跑若干局，随机尝试操作，检查不会卡死、胜负与存活情况一致
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, BOARDS, content, newGame, OPEN_EYES, RuleError, score, sideOf, type Action, type BoardConfig, type BoardId, type RoleName } from './api.ts';
import type { Role } from '../src/index.ts';

/** 每个板子跑几局；交付前可以加大，例如 FUZZ_GAMES=40 */
const GAMES = Number(process.env.FUZZ_GAMES ?? 10);
const TYPES = ['wolfVote', 'knife', 'extraKnife', 'mimic', 'check', 'guard', 'charm', 'save', 'poison', 'signup', 'withdraw', 'vote', 'selfDestruct', 'duel', 'shoot', 'badge', 'worship', 'dance', 'peek', 'mask', 'cloak', 'bite', 'investigate', 'accuse', 'swap', 'fear', 'convert', 'hunt', 'gift', 'dream', 'direction', 'arrange', 'slaughter', 'boomTake', 'induce', 'take', 'sting', 'wardByDay', 'curse', 'bewitch', 'eclipse', 'ravenClaw', 'mist', 'revive', 'rewind', 'pickCard'];

/** 在哪些步骤睁眼算猜对 */
const guessedAt = (role: RoleName) => {
  const { joins, night }: Role = content.roles[role];
  return joins ?? night;
};

const run = (name: string, boardOf: (rnd: (n: number) => number) => BoardId | BoardConfig) => {
  test(`随机对局 ${name}`, () => {
    const wins = { good: 0, wolf: 0, fox: 0 };
    let quiet = false;
    for (let g = 0; g < GAMES; g++) {
      let x = g * 7919 + 1;
      const rnd = (n: number) => ((x = (x * 48271) % 2147483647), x % n);
      let s = newGame({ board: boardOf(rnd), seed: g });
      const seats = s.players.length;
      quiet = s.wins.includes('goodKeepQuiet');
      let turns = 0;
      while (s.phase.kind !== 'ended') {
        assert.ok(++turns < 10000, `第 ${g} 局没有结束`);
        for (let i = 0; i < 40 && s.phase.kind !== 'ended'; i++) {
          const type = s.rules.guessRoles && !rnd(12) ? OPEN_EYES : TYPES[rnd(TYPES.length)];
          if (['selfDestruct', 'boomTake', 'induce'].includes(type) && rnd(8)) continue;
          const a = { type, seat: 1 + rnd(seats), target: 1 + rnd(seats), ...(type === 'dance' || type === 'mist' ? { targets: [1 + rnd(seats), 1 + rnd(seats), 1 + rnd(seats)] } : type === 'swap' ? { targets: [1 + rnd(seats), 1 + rnd(seats)] } : {}), choice: ['check', 'poison', 'guard'][rnd(3)], join: rnd(3) === 0, clockwise: rnd(2) === 0, order: rnd(2) ? [0, 1] : [1, 0] } as Action;
          // 谍影重重里乱猜的人马上就死光了，所以猜错的大多不算
          if (type === OPEN_EYES && s.phase.kind === 'night' && !(s.steps[s.phase.step] in guessedAt(s.players[a.seat! - 1].role as RoleName)) && rnd(30)) continue;
          // 底牌的名字和礼物不一样，要另外选
          if (type === 'pickCard' && 'choice' in a) a.choice = s.buried?.[rnd(3)];
          const before = i === 0 ? JSON.stringify(s) : null;
          try {
            s = apply(s, a);
          } catch (e) {
            if (!(e instanceof RuleError)) throw e;
            if (before) assert.equal(JSON.stringify(s), before); // 被拒绝的操作不改变状态
          }
        }
        if (s.phase.kind !== 'ended') s = apply(s, { type: 'next' });
        assert.ok(s.players.every((p) => !p.out || !p.alive), '出局的人不应还存活');
        assert.ok(s.sheriff === null || !s.players[s.sheriff - 1].out || s.phase.kind === 'skills' || s.phase.kind === 'ended');
        if (s.phase.kind === 'speech' && s.announced) assert.ok(s.players.every((p) => p.alive !== p.out), '发言阶段死讯应已全部公布');
      }
      const scores = score(s);
      assert.ok(scores.length === seats && scores.every((x) => Number.isFinite(x.total)));
      const wolvesLeft = s.players.some((p) => p.alive && (p.turned?.camp ?? sideOf(p.role as RoleName)) === 'wolf');
      if (s.winner === 'good' && !(s.wins.includes('goodKeepQuiet') && s.quietNights! >= 3)) assert.equal(wolvesLeft, false);
      wins[s.winner as 'good' | 'wolf' | 'fox']++;
    }
    // 乱点的狼人很少刀中人，连续平安夜能赢的板子几乎都是好人赢；狼人赢的情况由 dual.test.ts 检查
    assert.ok(wins.good > 0 && (wins.wolf > 0 || quiet), JSON.stringify(wins));
  });
};

for (const board of Object.keys(BOARDS) as BoardId[]) run(board, () => board);
// 6 到 18 人，角色随机，同一个角色可以有几个
run('自定义板子', (rnd) => {
  const all = Object.keys(content.roles) as RoleName[];
  // 复刻牌只能用在每人几张牌的板子
  const single = all.filter((r) => !content.roles[r].copiesCard && !content.roles[r].usesBuried);
  const pick = (list: RoleName[], n: number) => Array.from({ length: n }, () => list[rnd(list.length)]);
  const size = 6 + rnd(13);
  const wolves = Math.max(1, Math.floor(size / 3));
  const roles = [...pick(single.filter((r) => sideOf(r) === 'wolf'), wolves), ...pick(single.filter((r) => sideOf(r) === 'good'), size - wolves)];
  if (!rnd(3)) roles[roles.length - 1] = 'curseFox';
  return { roles, rules: { witchSelfSave: ['never', 'firstNight', 'always'][rnd(3)], sheriff: rnd(3) > 0 } };
});
// 谍影重重，人数和身份自己定
run('自定义谍影重重', (rnd) => {
  // 还不能在这种玩法里用的（shared/boards.ts 的 NOT_GUESSABLE）
  const not = ['merchant', 'lampSeer', 'awakenedGargoyle', 'lurkingWolf', 'copycat', 'wolf', 'villager', 'treasureMaster', 'psychic', 'poisoner', 'maskedMan'];
  const kinds = (side: string) => (Object.keys(content.roles) as RoleName[]).filter((r) => sideOf(r) === side && !not.includes(r));
  const pick = (list: RoleName[], n: number) => Array.from({ length: n }, () => list.splice(rnd(list.length), 1)[0]);
  const wolves = 2 + rnd(3);
  return {
    rules: { guessRoles: true, sheriff: false, witchSelfSave: 'never' },
    roles: ['wolf', ...pick(kinds('wolf'), wolves - 1), ...pick(kinds('good'), 2 + rnd(6)), ...(rnd(3) ? [] : ['curseFox' as RoleName]), ...Array<RoleName>(3 + rnd(3)).fill('villager')],
  };
});
// 每人两张牌，角色随机
run('自定义双身份', (rnd) => {
  const all = (Object.keys(content.roles) as RoleName[]).filter((r) => !content.roles[r].copiesCard && !content.roles[r].usesBuried);
  const pick = (camp: string, n: number) => Array.from({ length: n }, () => all.filter((r) => sideOf(r) === camp)[rnd(all.filter((r) => sideOf(r) === camp).length)]);
  const size = 6 + rnd(7);
  return { cardsEach: 2, roles: [...pick('wolf', 4), ...pick('good', size * 2 - 5), 'copycat'], wins: ['wolfKillAll', 'goodKillWolfCards'] };
});
