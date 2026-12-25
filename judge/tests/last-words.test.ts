import { describe, expect, it } from 'vitest';
import { choicesOf, customId, findBoard, partners } from '../shared/boards.ts';
import { Table } from './table.ts';

/** Every role that a host can put on a board, new ones included. */
const everyRole = ['wolf', 'villager', ...(['wolf', 'god', 'villager', 'third'] as const).flatMap((camp) => choicesOf(camp))];

class Day extends Table {
  /** Who had last words so far. */
  readonly spoke = new Set<number>();
  /** From the engine, because some players do not know their own role. */
  one = (role: string, not?: string) => this.tokens.find((x) => this.s.game!.state.players[this.seat(x) - 1]!.role === role && x !== not)!;
  out = () => this.view('screen').game!.seats.flatMap((s) => (s.out && s.out !== 'night' ? [s.seat] : []));
  can = (x: string, skill: string) => this.view(x).game!.me!.day?.skills.find((k) => k.skill === skill);
  step() {
    if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
    else this.wait();
    if (this.stage.kind === 'lastWords') for (const x of this.stage.seats) this.spoke.add(x);
  }
  /** False when the game ends first: then nobody speaks any more. */
  to(...kinds: string[]) {
    for (let i = 0; !kinds.includes(this.stage.kind); i++) {
      if (this.stage.kind === 'over') return false;
      if (i > 200) throw new Error(`never came to ${kinds}`);
      this.step();
    }
    return true;
  }
  use = (x: string, skill: string, target?: string) => {
    if (!this.can(x, skill)) return;
    this.do(x, { type: 'move', skill, targets: target ? [this.seat(target)] : [] });
    if (this.stage.kind === 'lastWords') for (const s of this.stage.seats) this.spoke.add(s);
  };
  vote(target: string) {
    this.to('exileVote', 'verdict');
    if (this.stage.kind !== 'exileVote') return;
    const { voters, candidates } = this.stage;
    if (candidates.includes(this.seat(target))) for (const x of this.tokens) if (this.stage.kind === 'exileVote' && voters.includes(this.seat(x))) this.do(x, { type: 'vote', target: this.seat(target) });
  }
}

/** How somebody leaves by day: who else has to be on the board, and what they do to this player. */
const ways: Record<string, { needs?: string; act: (t: Day, me: string, by: string) => void }> = {
  exiled: { act: (t, me) => t.vote(me) },
  'broke off the day': { act: (t, me) => t.use(me, 'selfDestruct') },
  'took one along': { act: (t, me) => t.use(me, 'boomTake', t.one('villager', me)) },
  shot: { needs: 'hunter', act: (t, me, by) => { t.vote(by); if (t.to('exit', 'night')) t.use(by, 'shoot', me); } },
  'in a duel': { needs: 'knight', act: (t, me, by) => t.use(by, 'duel', me) },
  'taken by the White Wolf King': { needs: 'whiteWolfKing', act: (t, me, by) => t.use(by, 'boomTake', me) },
  induced: { needs: 'awakenedWhiteWolfKing', act: (t, me, by) => { t.use(by, 'induce', me); if (t.to('exit', 'lastWords', 'night')) t.use(me, 'take', t.one('villager', me)); } },
  'taken by whoever was induced': { needs: 'awakenedWhiteWolfKing', act: (t, me, by) => { t.use(by, 'induce', by); if (t.to('exit', 'night')) t.use(by, 'take', me); } },
  'stung by the Pufferfish': { needs: 'pufferfish', act: (t, _me, by) => { t.vote(by); if (t.to('dusk', 'night')) t.use(by, 'sting'); } },
  'after the Wolf Beauty': { needs: 'wolfBeauty', act: (t, _me, by) => t.vote(by) },
  'named by the Detective': { needs: 'detective', act: (t, me, by) => { t.use(by, 'investigate'); if (t.to('verdict', 'night')) t.use(by, 'accuse', me); } },
};

describe('whoever leaves by day has last words', () => {
  const reached = new Set<string>();
  for (const [way, { needs, act }] of Object.entries(ways)) {
    it(`${way}: every role`, () => {
      for (const role of everyRole) {
        const counts: Record<string, number> = { wolf: 3, villager: 5, seer: 1, witch: 1 };
        for (const r of [role, needs]) for (const x of r ? [r, partners[r]] : []) if (x) counts[x] ??= 1;
        if (role === needs) continue;
        const id = customId(counts);
        const t = new Day(Table.start(id, findBoard(id)!.players, 7).s);
        t.do('t1', { type: 'nightfall' });
        const me = t.one(role);
        const by = needs ? t.one(needs) : me;
        if (needs === 'wolfBeauty') {
          t.waitFor('wolfBeauty');
          if (t.turn(by)?.skills[0]?.seats.includes(t.seat(me))) t.do(by, { type: 'choose', skill: 'charm', targets: [t.seat(me)] });
        }
        t.to('speech');
        // Whoever left in the first night has spoken too, which is another rule.
        t.spoke.clear();
        act(t, me, by);
        const over = !t.to('night');
        const left = t.out();
        if (left.includes(t.seat(me))) reached.add(`${way} ${role}`);
        // The White Cat stays for another day first.
        if (over) continue;
        expect([...t.spoke].sort((a, b) => a - b), `${role} ${way}`).toEqual(left);
        t.to('speech');
        if (t.to('night')) expect([...t.spoke].sort((a, b) => a - b), `${role} ${way}, a day later`).toEqual(t.out());
      }
    });
  }
  it('and the tests above did send players away in each of these ways', () => {
    for (const way of Object.keys(ways)) expect([...reached].filter((x) => x.startsWith(`${way} `)).length, way).toBeGreaterThan(way.startsWith('took') ? 0 : way.startsWith('broke') ? 3 : 10);
    // The Idiot and the White Cat stay in. The Merchant here gave a gift to a wolf, and was gone by daybreak.
    expect(everyRole.filter((r) => !reached.has(`exiled ${r}`)).sort()).toEqual(['idiot', 'merchant', 'whiteCat']);
  });
});
