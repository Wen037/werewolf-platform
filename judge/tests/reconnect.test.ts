import { describe, expect, it } from 'vitest';
import { HOST_SEAT } from '../shared/protocol.ts';
import { addMember, applyAction, newRoom, once, viewFor, voiceBack, type RoomState } from '../worker/room-state.ts';
import { act, seen, Table } from './table.ts';

const night = () => {
  const t = Table.start('classic', 12, 7);
  for (const token of t.tokens) t.do(token, { type: 'ready' });
  return t;
};

/** What the room does with an action, `at` being what the phone saw when it was tapped. */
function post(t: Table, token: string, id: string, at: string, seat: number) {
  const { s, now } = t;
  t.s = once(s, { id, at }, () => applyAction(s, token, { type: 'move', skill: 'check', targets: [seat] }, { now, seed: () => 1, id: () => '', online: new Set() }));
}

describe('an action sent again after a dropped connection', () => {
  const atSeer = () => {
    const t = night();
    t.waitFor('seer');
    const seer = t.who('seer');
    return { t, seer, at: t.view(seer).game!.at, target: t.seat(seer) === 1 ? 2 : 1 };
  };

  it('counts while the same step is open, and only once', () => {
    const { t, seer, at, target } = atSeer();
    t.now += 5_000;
    post(t, seer, 'x1', at, target);
    expect(t.turn(seer)!.used).toEqual([{ skill: 'check', targets: [target] }]);
    const settled = t.s;
    post(t, seer, 'x1', at, target);
    expect(t.s).toBe(settled);
  });

  it('is confirmed, not refused, when it had arrived the first time and the step is over', () => {
    const { t, seer, at, target } = atSeer();
    post(t, seer, 'x1', at, target);
    t.wait();
    const settled = t.s;
    post(t, seer, 'x1', at, target);
    expect(t.s).toBe(settled);
  });

  it('does not count at the very moment the time is up', () => {
    const { t, seer, at, target } = atSeer();
    const { s } = t;
    t.now = s.game!.endsAt!;
    expect(() => post(t, seer, 'x1', at, target)).toThrow('tooLate');
    expect(t.s).toBe(s);
    t.now -= 1;
    post(t, seer, 'x1', at, target);
    expect(t.turn(seer)!.used).toHaveLength(1);
  });

  it('changes nothing once the step has just ended, or in the next game', () => {
    const { t, seer, at, target } = atSeer();
    t.wait();
    const { s } = t;
    expect(() => post(t, seer, 'x1', at, target)).toThrow('tooLate');
    expect(t.s).toBe(s);
    while (t.stage.kind === 'night') t.wait();
    t.do('t1', { type: 'endGame' });
    t.do('t1', { type: 'start' });
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    t.waitFor('seer');
    expect(() => post(t, seer, 'x1', at, target)).toThrow('tooLate');
  });

  it('is not remembered when it was refused', () => {
    const { t, seer, at } = atSeer();
    expect(() => post(t, seer, 'x1', at, 99)).toThrow('refused');
    expect(t.s.done ?? []).not.toContain('x1');
  });
});

describe('who is offline', () => {
  it('is hidden from everyone during the night, and shown before and after', () => {
    const t = Table.start('classic', 12, 7);
    const online = (token: string) => viewFor(t.s, token, seen('t1')).seats.map((s) => s.online);
    expect(online('screen')).toEqual([true, ...Array(11).fill(false)]);
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    while (t.stage.kind === 'night') {
      for (const token of ['screen', ...t.tokens]) expect(online(token)).toEqual(Array(12).fill(true));
      expect(viewFor(t.s, 'screen', seen())).toEqual(viewFor(t.s, 'screen', seen(...t.tokens)));
      t.wait();
    }
    expect(online('screen')).toEqual([true, ...Array(11).fill(false)]);
  });
});

describe('without the voice', () => {
  it('lets the open step run its full time, then waits', () => {
    const t = night();
    t.waitFor('wolves');
    t.voice = false;
    const { endsAt } = t.s.game!;
    t.wait();
    expect(t.now).toBe(endsAt);
    expect(t.stage).toEqual({ kind: 'night', night: 1, part: 'close', step: 'wolves' });
    expect(t.s.game!.endsAt).toBeNull();

    t.s = voiceBack(t.s, t.now + 60_000);
    expect(t.s.game!.endsAt).toBeGreaterThan(t.now + 60_000);
    t.voice = true;
    t.wait();
    expect(t.stage).toMatchObject({ part: 'act' });
  });

  it('waits before the first step too, and shows every phone the same', () => {
    const t = night();
    t.voice = false;
    t.wait();
    expect(t.stage).toMatchObject({ part: 'fall' });
    expect(t.s.game!.endsAt).toBeNull();
    for (const token of t.tokens) expect(t.turn(token)).toBeNull();
  });

  it('any player can go on without it, until dawn', () => {
    const t = night();
    t.voice = false;
    t.wait();
    expect(() => t.do('screen', { type: 'carryOn' })).toThrow('notNow');
    t.do('t5', { type: 'carryOn' });
    expect(() => t.do('t5', { type: 'carryOn' })).toThrow('notNow');
    while (t.stage.kind === 'night') t.wait();
    expect(t.stage).toMatchObject({ kind: 'signup', day: 1 });
  });

  it('waits again if the voice came back and went away once more', () => {
    const t = night();
    t.voice = false;
    t.wait();
    t.do('t5', { type: 'carryOn' });
    t.voice = true;
    t.wait();
    t.voice = false;
    t.wait();
    expect(t.s.game!.endsAt).toBeNull();
  });
});

describe('a new phone', () => {
  const joined = (seat: number) => {
    const t = Table.start('classic', 12, 7);
    t.s = addMember(t.s, 'new', 'player', '换手机', 'a99');
    t.do('new', { type: 'claim', seat });
    return t;
  };
  const claims = (t: Table, token: string) => viewFor(t.s, token, seen()).claims;
  const answer = (t: Table, token: string, ok = true, online: string[] = []) => {
    const id = Object.values(t.s.members).find((m) => m.claim)!.claim!.id;
    t.s = act(t.s, token, { type: 'answerClaim', claim: id, ok }, t.now, 1, new Set(online));
  };

  it('gets the seat and its cards once the host agrees, and the old phone is out', () => {
    const t = joined(5);
    const cards = t.view('t5').game!.me!.cards;
    expect(t.view('new').game!.me).toBeNull();
    expect(claims(t, 't1')).toEqual([{ id: 1, seat: 5, owner: '玩家5', name: '换手机', account: 'none', agreed: false }]);
    for (const other of ['t2', 't5', 'new', 'screen']) expect(claims(t, other)).toEqual([]);
    answer(t, 't1');
    expect(t.view('new').me).toMatchObject({ kind: 'player', seat: 5, name: '玩家5', claim: null });
    expect(t.view('new').game!.me!.cards).toEqual(cards);
    expect(() => t.view('t5')).toThrow('signedOut');
  });

  it('gets nothing from anyone but the host, or while the old phone is connected', () => {
    const t = joined(5);
    for (const other of ['t2', 't5', 'new', 'screen']) expect(() => answer(t, other)).toThrow('notHost');
    expect(() => answer(t, 't1', true, ['t5'])).toThrow('stillOnline');
    expect(t.view('new').game!.me).toBeNull();
    answer(t, 't1', false);
    expect(t.view('new').me).toMatchObject({ seat: null, claim: null });
  });

  it('is not handled at night, and the host’s phone shows no sign of it', () => {
    const t = joined(5);
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    expect(claims(t, 't1')).toEqual([]);
    expect(() => answer(t, 't1')).toThrow('notNow');
    while (t.stage.kind === 'night') t.wait();
    expect(claims(t, 't1')).toHaveLength(1);
    answer(t, 't1');
    expect(t.view('new').me.seat).toBe(5);
  });

  it.each([HOST_SEAT, 1])('needs two players to become the host (asked for %i)', (seat) => {
    const t = joined(seat);
    expect(claims(t, 't1')).toEqual([]);
    answer(t, 't2');
    answer(t, 't2');
    expect(t.view('new').me.kind).toBe('player');
    expect(claims(t, 't2')[0]!.agreed).toBe(true);
    answer(t, 't3');
    expect(t.view('new').me).toMatchObject({ kind: 'host', seat: 1 });
    expect(() => t.view('t1')).toThrow('signedOut');
  });

  it('tells the host whether both use the same account', () => {
    const asked = (owner?: number, claimer?: number) => {
      let s = newRoom('4821', '375', 'classic', 'H', '房主', 'a');
      s = act(addMember(s, 'A', 'player', '小明', 'a', owner), 'A', { type: 'sit', seat: 5 });
      s = act(addMember(s, 'B', 'player', '小明', 'a', claimer), 'B', { type: 'claim', seat: 5 });
      return viewFor(s, 'H', seen()).claims[0]!.account;
    };
    expect([asked(1, 1), asked(1, 2), asked(1), asked(undefined, 2), asked()]).toEqual(['same', 'other', 'other', 'none', 'none']);
  });

  it('cannot claim an empty seat, and seated players, screens and test rooms cannot claim', () => {
    let s: RoomState = addMember(newRoom('4821', '375', 'classic', 'H', '房主', 'a1'), 'A', 'player', '小满', 'a2');
    s = addMember(s, 'S', 'screen');
    expect(() => act(s, 'A', { type: 'claim', seat: 4 })).toThrow('badRequest');
    expect(() => act(s, 'S', { type: 'claim', seat: HOST_SEAT })).toThrow('badRequest');
    expect(() => act(s, 'H', { type: 'claim', seat: HOST_SEAT })).toThrow('badRequest');
    expect(() => act({ ...s, test: { taken: [] } }, 'A', { type: 'claim', seat: HOST_SEAT })).toThrow('badRequest');
  });
});

describe('a full room', () => {
  const crowd = (online: string[] = []) => {
    let s = Table.start('classic', 12, 7).s;
    for (let n = 1; n <= 60; n++) s = addMember(s, `x${n}`, 'player', '路人', 'a', undefined, new Set(online));
    return s;
  };

  it('lets the oldest watcher go, and never the players or the big screen', () => {
    const { members } = crowd();
    expect(Object.keys(members)).toHaveLength(40);
    for (let n = 1; n <= 12; n++) expect(members).toHaveProperty(`t${n}`);
    expect(members).toHaveProperty('screen');
    expect(members).toHaveProperty('x60');
    expect(members).not.toHaveProperty('x1');
  });

  it('keeps who is connected before who is away', () => {
    expect(crowd(['x1']).members).toHaveProperty('x1');
  });

  it('tells a watcher nothing but what the whole table knows', () => {
    const { game, me } = viewFor(crowd(), 'x60', seen());
    expect(me.seat).toBeNull();
    expect(game!.me).toBeNull();
    expect(() => act(crowd(), 'x60', { type: 'carryOn' })).toThrow('notNow');
  });
});
