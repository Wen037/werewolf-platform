import type { Skill, SkillId } from '../../contract/index.ts';
import { Bite, ExtraKnife, Hunt, KnifeSkill, Poison, RavenClaw } from './attacks.ts';
import { CheckCamp, CheckRole, FalseCheckCamp, Hex, Peek, Purge, SeeExiled, SeeRole } from './checks.ts';
import { Accuse, BloodMoon, BoomTake, Duel, Induce, InducedTake, Investigate, LaterSelfDestruct, Rewind, SelfDestruct, SelfDestructAfterInduce, Shoot, Sting } from './days.ts';
import { GiftCheck, GiftGuard, GiftPoison } from './gifts.ts';
import { GuardSkill, WolfGuard, Revive, Save, Ward, WardByDay } from './guards.ts';
import { Dream } from './dreams.ts';
import { Bewitch, Charm, Convert, Curse, Dance, Eclipse, Mask, Mist } from './marks.ts';
import { PackKnife, Slaughter } from './pack.ts';
import { Divined, ExtraLife, FearStatus, Flip, Hound, LastStand, MeetBabies, RavenJoin, Roar, StandIn, Turned, Venom } from './passives.ts';
import { MaskedStand, PickCard, Wounded } from './treasure.ts';
import { Cloak, Fear, Gift, Mimic, Swap, Worship } from './specials.ts';

// 每个技能只有一个对象，角色引用这些对象
export const packKnife = new PackKnife();
export const slaughter = new Slaughter();
export const loneKnife = new KnifeSkill();
export const extraKnife = new ExtraKnife();

export const save = new Save();
export const poison = new Poison();
export const bite = new Bite();
export const hunt = new Hunt();

export const guard = new GuardSkill('guard', ['knife']);
export const guardAll = new WolfGuard();

export const checkCamp = new CheckCamp();
export const falseCheckCamp = new FalseCheckCamp();
export const checkRole = new CheckRole();
/** 通灵师 */
export const seeRole = new SeeRole();
/** 盗宝大师 */
export const pickCard = new PickCard();
export const maskedStand = new MaskedStand();
/** 蒙面人 */
export const wounded = new Wounded();
/** 纯白之女 */
export const purge = new Purge();
/** 狼巫 */
export const hex = new Hex();
export const peek = new Peek();
export const seeExiled = new SeeExiled();

/** 觉醒守卫：夜里和白天 */
export const ward = new Ward();
export const wardByDay = new WardByDay();

/** 蚀时狼妃 */
export const eclipse = new Eclipse();
/** 狼鸦之爪 */
export const ravenJoin = new RavenJoin();
export const ravenClaw = new RavenClaw();
/** 炼金魔女 */
export const mist = new Mist();
export const revive = new Revive();

/** 乌鸦 */
export const curse = new Curse();
/** 子狐 */
export const bewitch = new Bewitch();
export const charm = new Charm();
export const dance = new Dance();
export const mask = new Mask();
export const convert = new Convert();
export const mimic = new Mimic();
export const worship = new Worship();
export const dream = new Dream();
export const cloak = new Cloak();
export const swap = new Swap();
export const fear = new Fear();
export const gift = new Gift();
const gifts = [new GiftCheck(), new GiftPoison(), new GiftGuard()];

export const selfDestruct = new SelfDestruct();
export const laterSelfDestruct = new LaterSelfDestruct();
export const bloodMoon = new BloodMoon();
export const boomTake = new BoomTake();
export const induce = new Induce();
export const inducedTake = new InducedTake();
export const selfDestructAfterInduce = new SelfDestructAfterInduce();
/** 河豚 */
export const sting = new Sting();
export const venom = new Venom();
export const duel = new Duel();
export const investigate = new Investigate();
export const accuse = new Accuse();
export const shoot = new Shoot();

/** 定序王子 */
export const rewind = new Rewind();

export const flip = new Flip();
/** 白猫 */
export const extraLife = new ExtraLife();
/** 熊 */
export const roar = new Roar();
/** 咒狐 */
export const divined = new Divined();
export const hound = new Hound();
export const lastStand = new LastStand();
export const turned = new Turned();
export const standIn = new StandIn();
export const meetBabies = new MeetBabies();
export const fearStatus = new FearStatus();

/** 登记表：状态里只存技能的 id，用它找回对象 */
export const skillsById = (list: Skill[]): Record<SkillId, Skill> => Object.fromEntries(list.map((k) => [k.id, k]));
export const skills = skillsById([
  packKnife, slaughter, loneKnife, extraKnife, save, poison, bite, hunt, guard, guardAll, checkCamp, falseCheckCamp, checkRole, peek, seeExiled,
  charm, dance, mask, convert, mimic, worship, dream, cloak, swap, fear, gift, ...gifts,
  selfDestruct, laterSelfDestruct, bloodMoon, duel, investigate, accuse, shoot, flip, hound, lastStand, turned, standIn, meetBabies, fearStatus,
  purge, hex, ward, wardByDay, curse, bewitch, boomTake, induce, inducedTake, selfDestructAfterInduce, sting, venom, extraLife, divined,
  eclipse, ravenJoin, ravenClaw, mist, revive, rewind, roar,
  seeRole, pickCard, maskedStand, wounded,
]);
