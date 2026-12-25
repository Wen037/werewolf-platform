import type { Skill, SkillId } from '../../contract/index.ts';
import { Bite, ExtraKnife, Hunt, KnifeSkill, Poison } from './attacks.ts';
import { CheckCamp, CheckRole, FalseCheckCamp, Peek, SeeExiled } from './checks.ts';
import { Accuse, BloodMoon, Duel, Investigate, LaterSelfDestruct, SelfDestruct, Shoot } from './days.ts';
import { GiftCheck, GiftGuard, GiftPoison } from './gifts.ts';
import { GuardSkill, Save } from './guards.ts';
import { Dream } from './dreams.ts';
import { Charm, Convert, Dance, Mask } from './marks.ts';
import { PackKnife, Slaughter } from './pack.ts';
import { ExitStatus, Flip, Hound, LastStand, MeetBabies, StandIn, Turned } from './passives.ts';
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
/** 觉醒隐狼模仿守卫：刀和毒都挡 */
export const guardAll = new GuardSkill('guardAll', ['knife', 'poison']);

export const checkCamp = new CheckCamp();
export const falseCheckCamp = new FalseCheckCamp();
export const checkRole = new CheckRole();
export const peek = new Peek();
export const seeExiled = new SeeExiled();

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
export const duel = new Duel();
export const investigate = new Investigate();
export const accuse = new Accuse();
export const shoot = new Shoot();

export const flip = new Flip();
export const hound = new Hound();
export const lastStand = new LastStand();
export const turned = new Turned();
export const standIn = new StandIn();
export const meetBabies = new MeetBabies();
export const shootStatus = new ExitStatus('shootStatus', 'shoot', 'canShoot');

/** 登记表：状态里只存技能的 id，用它找回对象 */
export const skillsById = (list: Skill[]): Record<SkillId, Skill> => Object.fromEntries(list.map((k) => [k.id, k]));
export const skills = skillsById([
  packKnife, slaughter, loneKnife, extraKnife, save, poison, bite, hunt, guard, guardAll, checkCamp, falseCheckCamp, checkRole, peek, seeExiled,
  charm, dance, mask, convert, mimic, worship, dream, cloak, swap, fear, gift, ...gifts,
  selfDestruct, laterSelfDestruct, bloodMoon, duel, investigate, accuse, shoot, flip, hound, lastStand, turned, standIn, meetBabies, shootStatus,
]);
