import { expect, it, vi } from 'vitest';
import { Room } from '../worker/room.ts';
import { addMember, type RoomState } from '../worker/room-state.ts';
import { Table, seen } from './table.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

it('sends night updates only to the phones whose views changed', () => {
  const t = Table.start('wolfKing', 12, 7);
  t.do('t1', { type: 'nightfall' });
  t.s = addMember(t.s, 'watcher', 'player', 'Watcher', 'a');
  const tokens = Object.keys(t.s.members);
  const sockets = tokens.map((token) => ({
    deserializeAttachment: vi.fn(() => ({ token, watching: null, sound: token === 'screen' })),
    send: vi.fn(),
  }));
  const room = Object.assign(Object.create(Room.prototype), { ctx: { getWebSockets: () => sockets } });
  function check(before: RoomState, recipients: string[]) {
    room.state = t.s;
    room.sendChanges(before, seen(...tokens));
    sockets.forEach(({ send, deserializeAttachment }, i) => {
      expect(deserializeAttachment).toHaveBeenCalledTimes(1);
      deserializeAttachment.mockClear();
      expect(send, tokens[i]).toHaveBeenCalledTimes(recipients.includes(tokens[i]!) ? 1 : 0);
      send.mockClear();
    });
  }

  t.waitFor('guard');
  const guard = t.who('guard');
  let before = t.s;
  t.do(guard, { type: 'choose', skill: 'guard', targets: [3] });
  check(before, [guard]);

  t.waitFor('wolves');
  const pack = t.tokens.filter((x) => t.turn(x)?.votes);
  before = t.s;
  t.do(pack[0]!, { type: 'chat', text: 'OK' });
  check(before, pack);
  before = t.s;
  t.do(pack[0]!, { type: 'move', skill: 'wolfVote', targets: [3] });
  check(before, pack);
});
