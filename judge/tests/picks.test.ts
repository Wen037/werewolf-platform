import { describe, expect, it } from 'vitest';
import { content } from '../engine/src/index.ts';
import { isNightUsable, isTeamUsable } from '../engine/src/contract/index.ts';
import type { PublicEvent, Stage } from '../shared/protocol.ts';
import { stageSeconds, steps } from '../shared/steps.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { Table } from './table.ts';

function night(board: string, seed = 7) {
  const t = Table.start(board, 12, seed);
  t.do('t1', { type: 'nightfall' });
  return t;
}
const usage = (t: Table, token: string, skill: string) => t.s.game!.state.players[t.seat(token) - 1]!.usage[skill];
/** The whole pack knifes this seat. */
function knife(t: Table, seat: number) {
  t.waitFor('wolves');
  for (const x of t.tokens) if (t.turn(x)?.skills.some((k) => k.team)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [seat] });
}
const words = (t: Table) => dayTexts.zh.say(t.stage as DayStage);
const news = (t: Table) => (t.stage as Extract<Stage, { kind: 'news' }>).events;
const types = (list: PublicEvent[]) => list.map((e) => e.type);
function until(t: Table, kind: Stage['kind']) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    expect(i, `never got to ${kind}`).toBeLessThan(60);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}

describe('picks at night', () => {
  it('counts the last one when time is up, without confirming', () => {
    const t = night('wolfKing');
    t.waitFor('guard');
    const guard = t.who('guard');
    const others = t.tokens.filter((x) => x !== guard).map((x) => JSON.stringify(t.view(x)));
    t.do(guard, { type: 'choose', skill: 'guard', targets: [3] });
    t.do(guard, { type: 'choose', skill: 'guard', targets: [5] });
    expect(t.turn(guard)!.picks).toEqual([{ skill: 'guard', targets: [5] }]);
    expect(t.tokens.filter((x) => x !== guard).map((x) => JSON.stringify(t.view(x)))).toEqual(others);
    expect(usage(t, guard, 'guard')).toBeUndefined();
    t.wait();
    expect(usage(t, guard, 'guard')).toMatchObject({ times: 1, last: [5] });
    expect(t.view(guard).game!.me!.past).toMatchObject([{ kind: 'skill', skill: 'guard', targets: [5] }]);
    t.waitFor('witch');
    expect(t.s.game!.picks).toBeUndefined();
  });

  it('counts nothing that was taken back', () => {
    const t = night('wolfKing');
    t.waitFor('guard');
    const guard = t.who('guard');
    t.do(guard, { type: 'choose', skill: 'guard', targets: [3] });
    t.do(guard, { type: 'takeBack', skill: 'guard' });
    expect(t.turn(guard)!.picks).toEqual([]);
    t.wait();
    expect(usage(t, guard, 'guard')).toBeUndefined();
  });

  it('lets the witch change from one potion to the other, and uses one', () => {
    const t = night('classic');
    const victim = t.seat(t.who('villager'));
    knife(t, victim);
    t.waitFor('witch');
    const witch = t.who('witch');
    const other = t.seat(t.who('seer'));
    t.do(witch, { type: 'choose', skill: 'poison', targets: [other] });
    t.do(witch, { type: 'choose', skill: 'save', targets: [victim] });
    expect(t.turn(witch)!.picks).toEqual([{ skill: 'save', targets: [victim] }]);
    expect(t.turn(witch)!.knives).toEqual([victim]);
    t.wait();
    expect(usage(t, witch, 'save')).toMatchObject({ times: 1 });
    expect(usage(t, witch, 'poison')).toBeUndefined();
  });

  it('refuses what the rules do not allow', () => {
    const t = night('classic');
    const victim = t.seat(t.who('villager'));
    knife(t, victim);
    t.waitFor('witch');
    expect(() => t.do(t.who('witch'), { type: 'choose', skill: 'save', targets: [t.seat(t.who('seer'))] })).toThrow('refused');
    expect(() => t.do(t.who('villager'), { type: 'choose', skill: 'poison', targets: [1] })).toThrow('notNow');
  });

  it('counts a check that was not confirmed when time is up, and one that was only once', () => {
    for (const confirms of [false, true]) {
      const t = night('classic');
      t.waitFor('seer');
      const seer = t.who('seer');
      const target = t.seat(t.who('wolf'));
      expect(t.turn(seer)!.skills[0]).toMatchObject({ skill: 'check', confirm: true });
      t.do(seer, { type: 'choose', skill: 'check', targets: [1] });
      t.do(seer, { type: 'choose', skill: 'check', targets: [target] });
      expect(t.turn(seer)).toMatchObject({ picks: [{ skill: 'check', targets: [target] }], used: [] });
      // Nothing is told before it is confirmed.
      expect(t.turn(seer)!.checked ?? []).toEqual([]);
      if (confirms) {
        t.do(seer, { type: 'move', skill: 'check', targets: [target] });
        expect(t.turn(seer)).toMatchObject({ picks: [], checked: [{ seat: target, result: 'wolf' }] });
      }
      t.wait();
      expect(t.view(seer).game!.me!.past.filter((n) => n.kind === 'skill')).toEqual([{ kind: 'skill', night: 1, skill: 'check', targets: [target], result: 'wolf' }]);
    }
  });

  it('leaves a choice the player must make to chance only when none was made', () => {
    const t = night('awakenedGargoyle');
    t.waitFor('awakened');
    const wolf = t.who('awakenedGargoyle');
    const [k] = t.turn(wolf)!.skills;
    t.do(wolf, { type: 'choose', skill: 'convert', targets: [k!.seats.at(-1)!] });
    t.wait();
    expect(usage(t, wolf, 'convert')!.last).toEqual([k!.seats.at(-1)]);
  });

  it('has a button to confirm in every step with something to choose, and in no other', () => {
    // The skills of these steps are only granted during the game.
    const choosing = new Set(['dog', 'lucky', 'ravenClaw']);
    const all = Object.values(content.roles).flatMap((role) => Object.entries(role.night));
    // The Raven Claw is in the step of the pack without a skill there, so one role alone does not decide it.
    for (const [step, skills] of all) if (skills.some((k) => isNightUsable(k) || isTeamUsable(k))) choosing.add(step);
    for (const [step] of all) expect(!!steps[step]!.confirm, step).toBe(choosing.has(step));
  });
});

describe('times', () => {
  it('gives the wolves 40 seconds in the first night and 20 later, and the host can change both', () => {
    const lengths = (board: string, set?: [string, number][]) => {
      const t = Table.start(board, 12, 7);
      if (set) {
        t.do('t1', { type: 'endGame' });
        for (const [step, seconds] of set) t.do('t1', { type: 'setSeconds', step, seconds });
        t.do('t1', { type: 'start' });
      }
      t.do('t1', { type: 'nightfall' });
      return [1, 2].map((n) => {
        while (!(t.stage.kind === 'night' && t.stage.night === n && t.stage.part === 'act' && t.stage.step === 'wolves')) {
          if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
          else t.wait();
        }
        return (t.s.game!.endsAt! - t.now) / 1000 - 4;
      });
    };
    expect(lengths('classic')).toEqual([40, 20]);
    expect(lengths('classic', [['wolves', 60], ['wolvesLater', 30]])).toEqual([60, 30]);
    // The Shadow Seer's board gives the wolves longer.
    expect(lengths('lampSeer')).toEqual([70, 50]);
    expect(lengths('lampSeer', [['wolves', 60]])).toEqual([60, 50]);
    expect([stageSeconds({ kind: 'direction' }, {}), stageSeconds({ kind: 'exileVote' }, {})]).toEqual([10, 10]);
  });

  it("shows the host the board's own times, and leaves them behind with the board", () => {
    const t = Table.start('lampSeer', 12, 7);
    t.do('t1', { type: 'endGame' });
    expect(t.view('t1').seconds).toMatchObject({ wolves: 70, wolvesLater: 50, witch: 15 });
    t.do('t1', { type: 'setBoard', board: 'classic' });
    expect(t.view('t1').seconds).toMatchObject({ wolves: 40, wolvesLater: 20 });
  });
});

describe('who left at night and then blew up', () => {
  /** A wolf is poisoned, then breaks off the election. */
  function poisoned(board: string) {
    const t = night(board);
    const wolf = t.who('wolf');
    const other = t.tokens.find((x) => x !== wolf && t.roleOf(x) === 'wolf')!;
    t.waitFor('witch');
    t.do(t.who('witch'), { type: 'choose', skill: 'poison', targets: [t.seat(wolf)] });
    until(t, 'signup');
    return { t, wolf, other, seat: t.seat(wolf) };
  }

  it('is among the deaths of the night, and has last words', () => {
    const { t, wolf, seat } = poisoned('classic');
    t.do(wolf, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(types(news(t))).toEqual(['selfDestruct', 'electionPaused', 'signup', 'nightDeaths']);
    expect(words(t)).toContain(`昨晚 ${seat} 号出局。`);
    expect(words(t)).not.toContain('平安夜');
    t.wait();
    // Everyone knows that whoever blows up cannot shoot, so nobody is asked, even with a hunter on the board.
    expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seats: [seat] });
    t.do('t1', { type: 'next' });
    expect(t.stage).toMatchObject({ kind: 'night', night: 2 });
  });

  it('still counts when another wolf blows up', () => {
    const { t, other, seat } = poisoned('classic');
    t.do(other, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(news(t)).toContainEqual({ type: 'nightDeaths', seats: [seat] });
    t.wait();
    // The one who died at night might be the hunter.
    expect(t.stage).toMatchObject({ kind: 'exit', asks: true });
  });
});

describe('exit skills', () => {
  const morning = (board: string) => {
    const t = night(board);
    const victim = t.who('villager');
    knife(t, t.seat(victim));
    until(t, 'signup');
    return { t, victim };
  };

  it('are not asked for when no role on the board has one', () => {
    const { t, victim } = morning('beauty');
    until(t, 'news');
    while (t.stage.kind !== 'lastWords') {
      expect(t.stage.kind).not.toBe('exit');
      t.wait();
    }
    expect(t.stage).toMatchObject({ seats: [t.seat(victim)] });
  });

  it('leave only the badge to pass on, and no waiting once that is done', () => {
    const { t, victim } = morning('beauty');
    const seat = t.seat(victim);
    t.do(victim, { type: 'signup', join: true });
    until(t, 'exit');
    expect(t.stage).toMatchObject({ badge: seat, asks: false });
    expect(words(t)).toBe(`${seat} 号请移交警徽。`);
    expect(t.s.game!.endsAt! - t.now).toBe(14_000);
    const heir = t.view(victim).game!.me!.day!.badge![0]!;
    t.do(victim, { type: 'badge', target: heir });
    expect(news(t)).toEqual([{ type: 'badgePassed', by: seat, target: heir }]);
    t.wait();
    expect(t.stage.kind).toBe('lastWords');
  });
});

describe('the end', () => {
  it('shows the result at once, with what ended the game', () => {
    const t = night('classic');
    const wolves = t.tokens.filter((x) => t.roleOf(x) === 'wolf');
    for (const w of wolves) {
      until(t, 'exileVote');
      for (const seat of (t.stage as { voters: number[] }).voters) t.do(`t${seat}`, { type: 'vote', target: t.seat(w) });
      t.wait();
      if (w !== wolves.at(-1)) until(t, 'night');
    }
    const last = t.seat(wolves.at(-1)!);
    expect(t.stage).toMatchObject({ kind: 'over', winner: 'good', events: [{ type: 'exiled', seat: last }] });
    expect(words(t)).toBe(`${last} 号被放逐。游戏结束，好人胜利。`);
    expect(dayTexts.en.say(t.stage as DayStage)).toMatch(new RegExp(`Seat ${last} .*The game is over`));
  });
});
