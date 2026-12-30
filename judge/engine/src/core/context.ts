import {
  isNightUsable, isTeamUsable, type CampId, type CauseId, type GameContext, type GameState, type GrantOptions, type GroupId, type Player, type Right,
  type Role, type RoleId, type Seat, type Skill, type SkillId, type StepId, type Target, type Usage,
} from '../contract/index.ts';
import type { Deaths, MatchBase } from './ports.ts';
import { nextRandom } from './random.ts';

type Needs = Pick<MatchBase, 's' | 'content' | 'at' | 'living' | 'owned' | 'skill' | 'cause' | 'log'> & { deaths: Pick<Deaths, 'strike' | 'protections' | 'deed'> };

/** 交给技能的 GameContext：技能只能通过它读写局面 */
export class SkillContext implements GameContext {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }
  get s(): GameState {
    return this.m.s;
  }

  // ── 查 ──
  at(seat: Seat): Player {
    return this.m.at(seat);
  }
  role(id: RoleId): Role {
    return this.m.content.roles[id];
  }
  roleOf(seat: Seat): Role {
    return this.role(this.at(seat).role);
  }
  hand(seat: Seat): Role[] {
    const p = this.at(seat);
    return p.alive ? p.cards.map((c) => this.role(c.role)) : [];
  }
  skill(id: SkillId): Skill {
    return this.m.skill(id);
  }
  campOf(seat: Seat): CampId {
    return this.at(seat).turned?.camp ?? this.m.content.campOfCards(this.allCards(seat));
  }
  groupOf(seat: Seat): GroupId {
    const { turned, combos } = this.at(seat);
    const { camp, group } = this.roleOf(seat);
    // 手牌合起来算另一个阵营时，不能再按这张牌的类别数人
    return turned?.group ?? combos.map((id) => this.m.content.combos[id].group).find((x) => x) ?? (camp === this.campOf(seat) ? group : this.campOf(seat));
  }
  /** 手上和掉了的牌 */
  private allCards(seat: Seat): Role[] {
    const { cards, lost } = this.at(seat);
    return [...lost, ...cards].map((c) => this.role(c.role));
  }
  sideOf(seat: Seat): CampId {
    // 跟随的人自己也可能跟随别人；互相跟随时走满一圈就停
    for (let i = 0; i < this.s.players.length && this.at(seat).follows !== null; i++) seat = this.at(seat).follows!;
    return this.campOf(seat);
  }
  seenCamp(seat: Seat): CampId {
    const { turned, cards, lost, disguise } = this.at(seat);
    const waiting = cards.slice(1).map((c) => this.role(c.role)).filter((r) => !r.concealed);
    const seen = [...lost.map((c) => this.role(c.role)), this.roleOf(seat), ...waiting];
    // 模仿来的身份查起来是什么阵营，也跟着一样
    const mimicked = disguise === null ? undefined : this.role(disguise).seenAs;
    return turned?.camp ?? this.roleOf(seat).seenAs ?? mimicked ?? this.m.content.campOfCards(seen);
  }
  seenRole(seat: Seat): RoleId {
    return this.at(seat).disguise ?? this.at(seat).role;
  }
  isAlive(seat: Seat): boolean {
    return this.at(seat).alive;
  }
  canChoose(seat: Seat): boolean {
    return this.at(seat).opened?.right !== false && !this.at(seat).revoked.includes('beChosen');
  }
  allDead({ camp, group }: { camp?: CampId; group?: GroupId }): boolean {
    const set = this.s.players.filter((p) => (!camp || this.campOf(p.seat) === camp) && (!group || this.groupOf(p.seat) === group));
    return set.length > 0 && set.every((p) => !p.alive);
  }
  has(seat: Seat, skill: SkillId): boolean {
    this.skill(skill);
    return this.m.owned(seat).some((k) => k.id === skill);
  }
  anyoneHas(skill: SkillId): boolean {
    return this.m.living().some((p) => this.has(p.seat, skill));
  }
  inTeam(seat: Seat): boolean {
    return this.m.owned(seat).some(isTeamUsable);
  }
  teamAlive(): boolean {
    return this.m.living().some((p) => this.inTeam(p.seat));
  }
  knifeWaits(seat: Seat): boolean {
    const { knifeAfter } = this.roleOf(seat);
    return this.teamAlive() || this.m.living().some((p) => p.seat !== seat && knifeAfter.includes(p.role));
  }
  /** 开局以来队伍里的人，算上已经出局的，和掉了那张牌的 */
  team(): Seat[] {
    const hadCard = (p: Player) => p.lost.some((x) => Object.values(this.role(x.role).night).flat().some(isTeamUsable));
    return this.s.players.filter((p) => this.inTeam(p.seat) || hadCard(p)).map((p) => p.seat);
  }
  usage(seat: Seat, skill: SkillId): Usage {
    this.skill(skill);
    return this.at(seat).usage[skill] ?? { times: 0, targets: [], last: [], hit: [], lastRound: 0 };
  }
  pickedTonight(skill: SkillId): Seat[] {
    return this.s.players.map((p) => this.usage(p.seat, skill)).filter((u) => u.lastRound === this.s.round).flatMap((u) => u.hit);
  }
  attacked(cause: CauseId): Seat[] {
    return this.s.night.attacks.filter((x) => x.cause === cause).map((x) => x.aimed).sort((a, b) => a - b);
  }
  aim(named: Seat, by?: Seat): Target {
    const seat = this.s.night.swaps.reduce((x, [a, b]) => (x === a ? b : x === b ? a : x), named);
    return { named, seat: by !== undefined && this.mirrorOf(seat, by) ? by : seat };
  }
  private mirrorOf(seat: Seat, by: Seat) {
    return this.s.night.mirrors?.find((x) => x.seat === seat && x.camp === this.campOf(by));
  }
  isProtected(seat: Seat, cause: CauseId): boolean {
    return this.m.deaths.protections(seat, cause).length > 0;
  }
  isSealed(seat: Seat): boolean {
    return this.at(seat).sealed.includes(this.s.round);
  }

  // ── 夜里先记下 ──
  attack(cause: CauseId, target: Target | Seat, by?: Seat) {
    this.m.cause(cause);
    const { seat, named } = asTarget(target);
    const list = this.s.night.attacks;
    let hit = list.find((x) => x.cause === cause && x.target === seat);
    if (!hit) list.push((hit = { cause, target: seat, aimed: named, by: [] }));
    if (by) hit.by.push(by);
  }
  shield(target: Target | Seat, blocks: CauseId[], by?: Seat, bounces: CauseId[] = []) {
    this.s.night.shields.push({ target: asTarget(target).seat, blocks, by: by ?? null, ...(bounces.length && { bounces }) });
  }
  heal(target: Target | Seat, cures: CauseId[], by?: Seat) {
    this.s.night.heals.push({ target: asTarget(target).seat, cures, by: by ?? null });
  }
  swap(a: Seat, b: Seat) {
    this.s.night.swaps.push([a, b]);
  }
  mirror(target: Target, camp: CampId, by: Seat) {
    (this.s.night.mirrors ??= []).push({ seat: target.seat, camp, by });
  }
  undo(cause: CauseId, named: Seat, by: Seat) {
    this.m.cause(cause);
    this.s.night.attacks = this.s.night.attacks.filter((x) => x.cause !== cause || x.aimed !== named);
    this.m.deaths.deed('healed', named, cause, [by]);
  }

  // ── 出局 ──
  strike(target: Seat | Seat[], cause: CauseId, by?: Seat): Seat[] {
    return this.m.deaths.strike(target, cause, by ? [by] : []);
  }
  doom(seat: Seat, cause: CauseId) {
    this.m.cause(cause);
    this.s.doomed.push({ seat, cause });
  }
  protect(seat: Seat, causes?: CauseId[], by?: Seat) {
    this.at(seat).protections.push({ round: this.s.round, causes: causes ?? null, by: by ?? null, ...(this.s.phase.kind !== 'night' && { byDay: true as const }) });
  }
  ward(seat: Seat, by: Seat) {
    this.protect(seat, undefined, by);
    this.at(seat).protections.at(-1)!.absolute = true;
  }

  // ── 改变玩家 ──
  grant(seat: Seat, skill: SkillId, { step, now, rounds }: GrantOptions = {}) {
    const k = this.skill(skill);
    const isNight = isNightUsable(k) || isTeamUsable(k);
    const ph = this.s.phase;
    // 没有指定时，夜间技能就在得到它的这一步使用；白天得到的，用本人自己的第一步
    const own = ph.kind === 'night' ? this.stepAt(ph.step) : Object.keys(this.roleOf(seat).night)[0];
    const from = (isNight || step) && !now ? this.s.round + 1 : this.s.round;
    this.at(seat).granted.push({ skill, step: step ?? (isNight ? (isNightUsable(k) ? k.step : undefined) ?? own ?? null : null), from, to: rounds ? from + rounds - 1 : null });
  }
  private stepAt(i: number): StepId {
    const id = this.s.steps[i];
    return this.s.turns[id]?.step ?? id;
  }
  seal(seat: Seat, nightsLater = 0) {
    if (!this.roleOf(seat).sealProof) this.at(seat).sealed.push(this.s.round + nightsLater);
  }
  convert(seat: Seat, camp: CampId, group: GroupId) {
    this.at(seat).turned = { camp, group };
  }
  disguise(seat: Seat, role: RoleId) {
    this.at(seat).disguise = role;
  }
  follow(seat: Seat, leader: Seat) {
    this.at(seat).follows = leader;
  }
  revoke(seat: Seat, rights: Right[]) {
    const p = this.at(seat);
    p.revoked = [...new Set([...p.revoked, ...rights])];
  }
  takeBadge(seat: Seat) {
    if (!this.s.rules.sheriff) return;
    this.s.sheriff = seat;
    this.s.badgeLost = false;
    this.log(true, 'badgeTaken', { seat });
  }
  /** 模仿过别人的，翻出来的也是模仿的身份 */
  reveal(seat: Seat) {
    this.markKnown(seat);
    this.log(true, 'revealed', { seat, role: this.seenRole(seat) });
  }
  markKnown(seat: Seat) {
    this.at(seat).known = true;
  }

  // ── 记录 ──
  record(seat: Seat, skill: SkillId, picked: Target[]) {
    const { times, targets } = this.usage(seat, skill);
    const last = picked.map((x) => x.named);
    const k = this.skill(skill);
    const direct = isNightUsable(k) && k.direct;
    for (const { named, seat: hit } of picked) {
      // 落回自己身上：记下是谁弄的，他由此知道生效了
      const mirror = hit === seat && !direct && this.s.phase.kind === 'night' ? this.mirrorOf(this.aim(named).seat, seat) : undefined;
      if (mirror) this.log(false, 'mirrored', { by: mirror.by, from: seat, target: named });
    }
    this.at(seat).usage[skill] = { times: times + 1, targets: [...targets, ...last], last, hit: picked.map((x) => x.seat), lastRound: this.s.round };
  }
  random(max: number): number {
    return nextRandom(this.s, max);
  }
  log(isPublic: boolean, type: string, data?: Record<string, unknown>) {
    this.m.log(isPublic, type, data);
  }
}

const asTarget = (x: Target | Seat): Target => (typeof x === 'number' ? { seat: x, named: x } : x);
