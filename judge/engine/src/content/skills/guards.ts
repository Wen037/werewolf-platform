import { DaySkill, NightSkill, type CauseId, type DayResult, type GameContext, type GameView, type Repeat, type Seat, type SkillId, type Target, type Window, type Withholder } from '../../contract/index.ts';

/** 守护一人。blocks 是能挡的死因。可以守自己，不能连续两晚守同一人。 */
export class GuardSkill extends NightSkill {
  readonly id: SkillId;
  readonly blocks: CauseId[];
  override readonly action = 'guard';
  override readonly self = true;
  override readonly family = 'guard';
  constructor(id: SkillId, blocks: CauseId[]) {
    super();
    this.id = id;
    this.blocks = blocks;
  }
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    g.shield(target, this.blocks, me);
  }
}

/** 觉醒隐狼模仿守卫，也叫机械守卫：刀和毒都挡。板子可以让挡下的毒弹回下毒的人。 */
export class WolfGuard extends GuardSkill {
  constructor() {
    super('guardAll', ['knife', 'poison']);
  }
  protected override use(g: GameContext, me: Seat, [target]: Target[]) {
    g.shield(target, this.blocks, me, g.s.rules.wolfGuard === 'bounces' ? ['poison'] : []);
  }
}

/** 觉醒守卫：每天夜里或白天守护一次，对方到当天白天结束前不会出局，优先级最高，什么死因都挡得住。不能连续两天守同一人。不算守护和解药的重叠。 */
export class Ward extends NightSkill {
  readonly id = 'ward';
  override readonly action = 'guard';
  override readonly self = true;
  protected override allow(g: GameView, me: Seat, target: Seat) {
    return wardedLastTime(g, me, target);
  }
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    g.ward(target.seat, me);
  }
}
export class WardByDay extends DaySkill {
  readonly id = 'wardByDay';
  readonly windows: Window[] = ['speech'];
  override readonly needsTarget = true;
  override readonly self = true;
  override ready(g: GameView, me: Seat) {
    return WARDS.some((id) => g.usage(me, id).lastRound === g.s.round) ? 'alreadyDone' : null;
  }
  override refusesTarget(g: GameView, me: Seat, target: Seat) {
    return wardedLastTime(g, me, target);
  }
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    g.ward(target, me);
    g.log(false, this.id, { by: me, target });
    return { stays: true };
  }
}
const WARDS = ['ward', 'wardByDay'];
const wardedLastTime = (g: GameView, me: Seat, target: Seat) =>
  WARDS.map((id) => g.usage(me, id)).some((u) => u.lastRound === g.s.round - 1 && u.last.includes(target)) ? 'sameTargetTwice' : null;

/** 女巫能否自救，由板子的规则决定 */
const canSaveSelf = ({ s }: GameView) => s.rules.witchSelfSave === 'always' || (s.rules.witchSelfSave === 'firstNight' && s.round === 1);

/** 解药：看到的刀口和能不能自救，都按号码算 */
export class Save extends NightSkill {
  readonly id = 'save';
  /** 狼妃的封锁弹不回解药 */
  override readonly direct = true;
  override readonly perGame = { times: 1, code: 'potionUsed' };
  override readonly oneOf = { group: 'potion', code: 'onePotionPerNight' };
  override readonly self = true;
  protected override allow(g: GameView, me: Seat, target: Seat) {
    if (target === me && !canSaveSelf(g)) return 'cannotSaveSelf';
    return g.attacked('knife').includes(target) ? null : 'notKnifed';
  }
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    g.heal(target, ['knife'], me);
  }
  override info(g: GameView, me: Seat) {
    const { times, lastRound } = g.usage(me, this.id);
    const left = times === 0;
    // 解药用完后，从下一晚起看不到刀口
    const knives = left || lastRound === g.s.round ? g.attacked('knife') : null;
    return { knives, canSave: left ? knives!.filter((x) => x !== me || canSaveSelf(g)) : [] };
  }
}

/** 炼金魔女的法老之蛇：公布昨夜之前，救活一个被狼刀的人。只有第一天能救自己。她活着又没用过时，昨夜的结果等发言完才公布。 */
export class Revive extends DaySkill implements Withholder {
  readonly id = 'revive';
  readonly windows: Window[] = ['rescue'];
  override readonly needsTarget = true;
  override readonly self = true;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  withholds(g: GameView, me: Seat) {
    return !this.spent(g, me);
  }
  /** 当晚技能被封，第二天也不能用 */
  protected override ready(g: GameView, me: Seat) {
    return g.isSealed(me) ? 'sealed' : null;
  }
  override refusesTarget(g: GameView, me: Seat, target: Seat) {
    if (target === me && g.s.round > 1) return 'cannotSaveSelf';
    return g.attacked('knife').includes(target) ? null : 'notKnifed';
  }
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    g.undo('knife', target, me);
    g.log(false, this.id, { by: me, target });
    return { stays: true };
  }
}
