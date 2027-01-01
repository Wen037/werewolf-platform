// npx vitest run --config tests/corners/vitest.config.ts
import { it } from 'vitest';
import assert from 'node:assert/strict';
import { boards } from '../../shared/boards.ts';
import { finishedGame } from '../../worker/review-store.ts';
import { addMember, viewFor } from '../../worker/room-state.ts';
import { newTestRoom, testAction, testTimeUp } from '../../worker/test-room.ts';
import { customBoards } from '../custom-boards.ts';
import { seen } from '../table.ts';

const roomBoards = [...boards, ...customBoards(26), ...customBoards(26, 'two'), ...customBoards(26, 'guess')];
const host = { token: 'host', watching: null };
it('plays complete games on a fixed clock', { timeout: 600_000 }, () => {
  let stages = 0, games = 0, required = 0;
  for (let i = 0; i < Number(process.env.GAME_ROUNDS ?? 3); i++) {
    for (const board of roomBoards) {
      const initial = 7919 * (games + 1);
      let seed = initial;
      const next = () => seed = (seed * 48271) % 2147483647;
      const outside = { now: 1000, seed: next, id: () => String(initial), online: new Set(['host', 'screen']) };
      let s = newTestRoom('4821', '375', board.id, 'host', 'Host', 'a');
      s = addMember(s, 'screen', 'screen');
      s = testAction(s, host, { type: 'start' }, [host], outside);
      const label = board.id + ' seed ' + initial;
      for (let step = 0; ; step++) {
        assert(step < 800, label);
        const g = s.game!;
        const screen = viewFor(s, 'screen', seen());
        assert.equal(screen.game!.me, null, label);
        assert.equal(screen.tester, undefined, label);
        assert.equal(screen.seats.length, board.players, label);
        if (g.stage.kind === 'over') {
          const review = finishedGame(s)!;
          assert.equal(review.winner, g.stage.winner, label);
          assert.equal(review.players.length, board.players, label);
          assert.equal(review.host, null, label);
          break;
        }
        assert.equal(finishedGame(s), null, label);
        const viewer = { ...host, watching: 1 + next() % board.players };
        const seat = viewer.watching;
        const member = Object.keys(s.members).find((k) => s.members[k]!.seat === seat)!;
        const { me, ...visible } = viewFor(s, member, seen()).game!;
        const { me: _public, ...common } = screen.game!;
        assert.deepEqual(visible, common, label);
        const turn = me!.turn;
        if (g.stage.kind === 'night' && g.state.players[seat - 1]!.out) assert(!turn?.skills.length, label);
        const due = turn?.skills.filter((k) => k.required && !k.team) ?? [];
        outside.now = g.endsAt ?? outside.now + 1;
        s = testTimeUp(s, [viewer], outside);
        for (const k of due) {
          assert(s.game!.state.log.slice(g.state.log.length).some((e) => e.by === seat && e.type === k.skill), label + ' ' + k.skill);
          required++;
        }
        stages++;
      }
      games++;
    }
  }
  console.log({ games, stages, required, boards: roomBoards.length });
});
