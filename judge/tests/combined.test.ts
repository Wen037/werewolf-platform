import { expect, it } from 'vitest';
import { addMember, once } from '../worker/room-state.ts';
import { Table } from './table.ts';

it.each(['guard', 'save', 'both'] as const)('settles a draft after a voice pause and a reconnect: %s', (mode) => {
  const t = Table.start('wolfKing', 12, 13);
  const target = t.who('villager');
  const targets = [t.seat(target)];
  t.do('t1', { type: 'nightfall' });
  t.waitFor('guard');
  if (mode !== 'save') t.do(t.who('guard'), { type: 'choose', skill: 'guard', targets });
  t.voice = false;
  t.wait();
  expect(t.s.game!.endsAt).toBeNull();
  t.voice = true;
  t.do(target, { type: 'carryOn' });
  t.waitFor('wolves');
  for (const p of t.tokens.filter((x) => t.turn(x)?.votes)) t.do(p, { type: 'move', skill: 'wolfVote', targets });
  t.waitFor('witch');
  const witch = t.who('witch');
  if (mode !== 'guard') {
    const envelope = { id: 'save', at: t.view(witch).game!.at };
    const choose = () => { t.do(witch, { type: 'choose', skill: 'save', targets }); return t.s; };
    t.s = once(t.s, envelope, choose);
    expect(once(t.s, envelope, () => { throw Error('duplicate'); })).toBe(t.s);
  }
  for (let i = 0; i < 50 && t.stage.kind !== 'speech'; i++) {
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
  expect(t.stage.kind).toBe('speech');
  expect(t.s.game!.state.players[targets[0]! - 1]!.alive).toBe(mode !== 'both');
});

it('keeps the same hand and discards the old ballot after a phone change and rollback', () => {
  const t = Table.start('classic', 12, 7);
  t.do('t1', { type: 'nightfall' });
  for (let i = 0; i < 60 && t.stage.kind !== 'exileVote'; i++) {
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
  expect(t.stage.kind).toBe('exileVote');
  const cards = t.view('t2').game!.me!.cards;
  t.do('t2', { type: 'vote', target: 3 });
  t.s = addMember(t.s, 'replacement', 'player', 'A', 'a');
  t.do('replacement', { type: 'claim', seat: 2 });
  t.do('t1', { type: 'answerClaim', claim: t.view('t1').claims[0]!.id, ok: true });
  expect(t.view('replacement').game!.me!.day!.vote).toBe(3);
  t.wait();
  t.do('t1', { type: 'goBack' });
  expect(t.stage.kind).toBe('exileVote');
  expect(t.view('replacement').game!.me!.cards).toEqual(cards);
  expect(t.view('replacement').game!.me!.day!.vote).toBeUndefined();
  t.do('replacement', { type: 'vote', target: 4 });
  expect(t.view('replacement').game!.me!.day!.vote).toBe(4);
});
