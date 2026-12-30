import assert from 'node:assert/strict';
import { apply, content, newGame, nightInfo, RuleError, type Action, type BoardId, type GameState, type RoleName, type RuleValue, type StepId } from './api.ts';

/** 每个板子固定座位，方便写用例 */
export const SEATS: Record<BoardId, RoleName[]> = {
  // 示例对局：狼 4、9、10、12；预言家 11；女巫 6；猎人 3；白痴 1；平民 2、5、7、8
  classic: ['idiot', 'villager', 'hunter', 'wolf', 'villager', 'witch', 'villager', 'villager', 'wolf', 'wolf', 'seer', 'wolf'],
  // 神 1–4，民 5–8，狼 9–11，特殊狼 12
  mirror: ['mirror', 'witch', 'hunter', 'guard', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'hiddenWolf'],
  // 神 1–5，民 6–10，觉醒隐狼 11，装甲狼 12，小狼 13–15
  mechArmor: ['mirror', 'crow', 'dreamer', 'hunter', 'witch', 'villager', 'villager', 'villager', 'villager', 'villager', 'hiddenWolf', 'armorWolf', 'wolf', 'wolf', 'wolf'],
  // 神 1–4，民 5–8，小狼 9、10，狼王 11，盗宝大师 12；底牌是摄梦人、平民、狼人
  treasure: ['psychic', 'poisoner', 'maskedMan', 'hunter', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolfKing', 'treasureMaster'],
  detective: ['detective', 'dog', 'witch', 'guard', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'phantomKing'],
  dance: ['seer', 'witch', 'guard', 'dancer', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'masker'],
  // 预女猎白的 8 号平民换成孤独少女
  classicMixed: ['idiot', 'villager', 'hunter', 'wolf', 'villager', 'witch', 'villager', 'lonelyGirl', 'wolf', 'wolf', 'seer', 'wolf'],
  wolfKing: ['seer', 'witch', 'hunter', 'guard', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfKing'],
  beauty: ['seer', 'witch', 'guard', 'knight', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfBeauty'],
  // 新的六个板子：神在前，民其次，狼在后，特殊狼 12
  magician: ['seer', 'witch', 'hunter', 'magician', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfKing'],
  dreamer: ['seer', 'witch', 'hunter', 'dreamer', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfKing'],
  lampSeer: ['seer', 'witch', 'guard', 'knight', 'lampSeer', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfKing'],
  awakenedGargoyle: ['seer', 'witch', 'hunter', 'guard', 'gravekeeper', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'awakenedGargoyle'],
  bloodMoon: ['seer', 'witch', 'idiot', 'witcher', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'bloodMoon'],
  nightmare: ['seer', 'witch', 'hunter', 'guard', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'nightmare'],
  merchant: ['seer', 'witch', 'guard', 'merchant', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfKing'],
  // 每人两张，比预设多了隐狼、白痴和替罪羊，好测到更多角色：1 预+民 2 女+民 3 猎+守 4 白痴+替罪羊 5 金宝宝 6 金宝宝（复刻）7 金刚狼 8 民+狼 9 民+隐狼
  dualIdentity: [
    'seer', 'villager', 'witch', 'villager', 'hunter', 'guard', 'idiot', 'scapegoat', 'villager', 'villager', 'copycat', 'villager',
    'wolf', 'wolf', 'villager', 'wolf', 'villager', 'lurkingWolf',
  ],
  // 每人两张：1 预+民 2 女+民 3 猎+守 4 金宝宝 5、6 民+狼
  dualIdentitySix: ['seer', 'villager', 'witch', 'villager', 'hunter', 'guard', 'villager', 'villager', 'villager', 'wolf', 'villager', 'wolf'],
  // 神 1–3，民 4–6，狼 7–9
  guessRoles: ['seer', 'witch', 'hunter', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf'],
  gargoyle: ['seer', 'witch', 'hunter', 'gravekeeper', 'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'gargoyle'],
};

export class Table {
  s: GameState;
  constructor(board: BoardId, opts: { seed?: number; rules?: Record<string, RuleValue>; dead?: number[] } = {}) {
    this.s = newGame({ board, seed: opts.seed ?? 1, roles: SEATS[board], rules: opts.rules });
    // 残局：直接设定已经出局的人
    for (const x of opts.dead ?? []) Object.assign(this.s.players[x - 1], { alive: false, out: true });
  }
  /** 换掉一个人的身份，只用在每人一张牌的板子 */
  assign(seat: number, role: string) {
    Object.assign(this.s.players[seat - 1], { role, cards: [{ role, copied: false }] });
    return this;
  }
  do(a: Action) { this.s = apply(this.s, a); return this; }
  next() { return this.do({ type: 'next' }); }
  rejects(a: Action, code: string) {
    assert.throws(() => apply(this.s, a), (e: unknown) => e instanceof RuleError && e.code === code);
    return this;
  }
  get kind() { return this.s.phase.kind; }
  get step(): StepId | null { return this.s.phase.kind === 'night' ? this.s.steps[this.s.phase.step] : null; }
  to(step: StepId) { while (this.step !== step) { assert.equal(this.kind, 'night'); this.next(); } return this; }
  /** 走到这个人单独睁眼的时段 */
  toTurn(seat: number) { return this.to(Object.keys(this.s.turns).find((id) => this.s.turns[id].seat === seat)!); }
  info(seat: number) { return nightInfo(this.s, seat); }
  knife(target: number | null) {
    this.to('wolves');
    for (const p of this.s.players) if (p.alive && p.cards.some((c, i) => content.roles[c.role as RoleName][i ? 'waitingNight' : 'night'].wolves?.some((k) => k.id === 'wolfVote'))) this.do({ type: 'wolfVote', seat: p.seat, target });
    return this;
  }
  /** 走完这一夜 */
  dawn() { while (this.kind === 'night') this.next(); return this; }
  signup(...seats: number[]) {
    for (const seat of seats) this.do({ type: 'signup', seat, join: true });
    return this.next();
  }
  votes(map: Record<number, number[]>) {
    for (const [target, seats] of Object.entries(map)) for (const seat of seats) this.do({ type: 'vote', seat, target: Number(target) });
    return this;
  }
  /** 从天亮走到白天发言：无人上警，技能都放弃 */
  toSpeech() {
    this.dawn();
    if (this.kind === 'signup') this.next();
    while (this.kind === 'skills') this.next();
    assert.equal(this.kind, 'speech');
    return this;
  }
  /** 全员投同一个人，放逐他 */
  exile(target: number) {
    assert.equal(this.kind, 'speech');
    this.next();
    const ph = this.s.phase;
    assert.ok(ph.kind === 'exileVote');
    for (const seat of ph.voters) this.do({ type: 'vote', seat, target });
    return this;
  }
  /** 出局技能都放弃，进入夜里 */
  sleep() { while (this.kind === 'skills') this.next(); assert.equal(this.kind, 'night'); return this; }
  alive(seat: number) { return this.s.players[seat - 1].alive; }
  causes(seat: number) { return this.s.players[seat - 1].causes; }
  last(type: string) { return this.s.log.findLast((e) => e.type === type); }
}
