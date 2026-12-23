import { NightSkill, type CauseId, type GameContext, type GameView, type Repeat, type Seat, type SkillId, type Target } from '../../contract/index.ts';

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

/** 女巫能否自救，由板子的规则决定 */
const canSaveSelf = ({ s }: GameView) => s.rules.witchSelfSave === 'always' || (s.rules.witchSelfSave === 'firstNight' && s.round === 1);

/** 解药：看到的刀口和能不能自救，都按号码算 */
export class Save extends NightSkill {
  readonly id = 'save';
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
