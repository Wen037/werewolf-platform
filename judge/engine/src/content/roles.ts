import { GodRole, ThirdPartyRole, VillagerRole, WolfRole, type Role } from '../contract/index.ts';
import { FOX, GOOD } from './camps.ts';
import * as k from './skills/index.ts';

/** 角色都是对象，由技能拼成 */
export const roles = {
  villager: new VillagerRole(),
  /** 孤独少女，也叫混血儿：始终算平民、查为好人，胜负跟随崇拜对象；恐惧对她无效 */
  lonelyGirl: new VillagerRole({ night: { lonelyGirl: [k.worship] }, sealProof: true }),
  /** 灯影预言家：算平民，以为自己是预言家，查验结果相反 */
  lampSeer: new VillagerRole({ night: { seer: [k.falseCheckCamp] }, selfRole: 'seer', mimicGives: [k.falseCheckCamp] }),
  /** 羊驼：算平民，没有技能 */
  alpaca: new VillagerRole(),

  // 神职
  seer: new GodRole({ night: { seer: [k.checkCamp] }, mimicGives: [k.checkCamp] }),
  witch: new GodRole({ night: { witch: [k.save, k.poison] }, mimicGives: [k.poison] }),
  /** 猎人：每晚睁眼看开枪状态 */
  hunter: new GodRole({ night: { hunter: [k.fearStatus] }, skills: [k.shoot], mimicGives: [k.shoot] }),
  idiot: new GodRole({ joins: { idiot: [] }, skills: [k.flip], mimicGives: [k.flip] }),
  guard: new GodRole({ night: { guard: [k.guard] }, mimicGives: [k.guardAll] }),
  knight: new GodRole({ joins: { knight: [] }, skills: [k.duel], mimicGives: [k.duel] }),
  mirror: new GodRole({ night: { mirror: [k.checkRole] }, mimicGives: [k.checkRole] }),
  /** 通灵师：技能就是魔镜少女的，只有名字不同 */
  psychic: new GodRole({ night: { psychic: [k.checkRole] }, mimicGives: [k.checkRole] }),
  /** 毒师：只有一瓶毒药 */
  poisoner: new GodRole({ night: { poisoner: [k.poison] }, mimicGives: [k.poison] }),
  /** 蒙面人 */
  maskedMan: new GodRole({ skills: [k.wounded], mimicGives: [k.wounded] }),
  gravekeeper: new GodRole({ night: { gravekeeper: [k.seeExiled] }, mimicGives: [k.seeExiled] }),
  detective: new GodRole({ joins: { detective: [] }, skills: [k.investigate, k.accuse], mimicGives: [k.investigate, k.accuse] }),
  /** 警犬：侦探指定的人出局后才有技能，只有当晚能用 */
  dog: new GodRole({ night: { dog: [] }, skills: [k.hound], mimicGives: [k.hound] }),
  dancer: new GodRole({ night: { dancer: [k.dance] }, immune: ['poison'], mimicGives: [k.dance] }),
  magician: new GodRole({ night: { magician: [k.swap] }, mimicGives: [k.swap] }),
  dreamer: new GodRole({ night: { dreamer: [k.dream] }, mimicGives: [k.dream] }),
  /** 猎魔人 */
  witcher: new GodRole({ night: { witcher: [k.hunt] }, immune: ['poison'], mimicGives: [k.hunt] }),
  /** 奇迹商人。luckyNotice 是大家一起看手机、确认自己是不是幸运儿；lucky 是幸运儿行动，排在当晚最后。 */
  merchant: new GodRole({ night: { merchant: [k.gift], luckyNotice: [], lucky: [] } }),

  /** 纯白之女：第二夜起查到狼，狼就出局 */
  pureLady: new GodRole({ night: { pureLady: [k.purge] }, mimicGives: [k.purge] }),
  /** 觉醒守卫：守住的人整个昼夜都不会出局 */
  awakenedGuard: new GodRole({ night: { awakenedGuard: [k.ward] }, skills: [k.wardByDay], mimicGives: [k.ward, k.wardByDay] }),
  crow: new GodRole({ night: { crow: [k.curse] }, mimicGives: [k.curse] }),
  /** 子狐 */
  foxKit: new GodRole({ night: { foxKit: [k.bewitch] }, mimicGives: [k.bewitch] }),
  /** 河豚 */
  pufferfish: new GodRole({ joins: { pufferfish: [] }, skills: [k.sting, k.venom], mimicGives: [k.sting] }),
  whiteCat: new GodRole({ joins: { whiteCat: [] }, skills: [k.extraLife], mimicGives: [k.extraLife] }),

  bear: new GodRole({ joins: { bear: [] }, skills: [k.roar], mimicGives: [k.roar] }),

  /** 定序王子 */
  sequencePrince: new GodRole({ joins: { sequencePrince: [] }, skills: [k.rewind], mimicGives: [k.rewind] }),
  /** 炼金魔女 */
  alchemist: new GodRole({ night: { alchemist: [k.mist] }, skills: [k.revive], mimicGives: [k.mist, k.revive] }),

  /** 替罪羊：放逐投票再次平票时，由他出局 */
  scapegoat: new GodRole({ joins: { scapegoat: [] }, skills: [k.standIn], mimicGives: [k.standIn] }),
  /** 复刻牌：只用在每人几张牌的板子，发牌时就变成同一人的另一张牌 */
  copycat: new VillagerRole({ copiesCard: true }),

  // 狼队：夜里见面，一起刀人
  wolf: new WolfRole({ night: { wolves: [k.packKnife] }, skills: [k.selfDestruct], mimicGives: [k.extraKnife] }),
  /** 隐狼：和狼队一起刀人。每人几张牌时放在最后，没轮到它也照样刀人，并且查不出来。 */
  lurkingWolf: new WolfRole({
    night: { wolves: [k.packKnife] }, waitingNight: { wolves: [k.packKnife] }, skills: [k.selfDestruct], mimicGives: [k.extraKnife],
    concealed: true, alwaysLast: true,
  }),
  /** 狼王：中刀、被放逐或被枪杀时带走一人；被毒、自爆不能 */
  wolfKing: new WolfRole({ night: { wolves: [k.packKnife] }, skills: [k.selfDestruct, k.shoot], mimicGives: [k.extraKnife, k.shoot], feature: [k.shoot] }),
  /** 白狼王：自爆时可以带走一人 */
  whiteWolfKing: new WolfRole({ night: { wolves: [k.packKnife] }, skills: [k.selfDestruct, k.boomTake], mimicGives: [k.boomTake], feature: [k.boomTake] }),
  /** 觉醒白狼王：诱导别人自爆 */
  awakenedWhiteWolfKing: new WolfRole({ night: { wolves: [k.packKnife] }, skills: [k.selfDestructAfterInduce, k.induce], mimicGives: [k.induce], feature: [k.induce] }),
  /** 狼巫：和狼队一起刀人，另外查身份 */
  wolfWitch: new WolfRole({ night: { wolves: [k.packKnife], wolfWitch: [k.hex] }, skills: [k.selfDestruct], mimicGives: [k.hex], feature: [k.hex] }),
  /** 蚀时狼妃 */
  eclipseConsort: new WolfRole({ night: { eclipseConsort: [k.eclipse], wolves: [k.packKnife] }, skills: [k.selfDestruct], mimicGives: [k.eclipse], feature: [k.eclipse] }),
  wolfBeauty: new WolfRole({
    night: { wolves: [k.packKnife], wolfBeauty: [k.charm] },
    untargetable: { wolfVote: 'cannotKnifeBeauty' },
    mimicGives: [k.charm],
    feature: [k.charm],
  }),
  /** 怪盗狼王 */
  phantomKing: new WolfRole({ night: { wolves: [k.packKnife], phantomKing: [k.cloak] }, skills: [k.laterSelfDestruct], mimicGives: [k.cloak], feature: [k.cloak] }),
  /** 血月使徒 */
  bloodMoon: new WolfRole({ night: { wolves: [k.packKnife] }, skills: [k.bloodMoon, k.lastStand], mimicGives: [k.bloodMoon, k.lastStand], feature: [k.bloodMoon, k.lastStand] }),
  /** 梦魇，手册叫噩梦之影 */
  nightmare: new WolfRole({ night: { nightmare: [k.fear], wolves: [k.packKnife] }, skills: [k.selfDestruct], mimicGives: [k.fear], feature: [k.fear] }),
  /** 觉醒石像鬼。只能首夜转化，模仿他的人下一夜才有技能，所以学不到；奇迹商人也一样。 */
  awakenedGargoyle: new WolfRole({ night: { wolves: [k.packKnife], awakened: [k.convert] }, skills: [k.selfDestruct], feature: [k.convert] }),

  // 单独行动的狼：狼队全部出局后带刀，改在狼人那一步睁眼。谍影重重里不分哪种狼，猜对了就和狼队一起刀人（joins）
  hiddenWolf: new WolfRole({ night: { hiddenWolf: [k.mimic], wolves: [k.loneKnife] }, joins: { wolves: [k.packKnife] }, feature: [k.mimic], copiedAs: 'wolf' }),
  /** 装甲狼：和觉醒隐狼一样模仿。觉醒隐狼先行动、先带刀，他也出局了才轮到装甲狼带刀。还没模仿过时，别人模仿他们，当作模仿小狼。 */
  armorWolf: new WolfRole({ night: { armorWolf: [k.mimic], wolves: [k.loneKnife] }, joins: { wolves: [k.packKnife] }, feature: [k.mimic], copiedAs: 'wolf', knifeAfter: ['hiddenWolf'] }),
  gargoyle: new WolfRole({ night: { gargoyle: [k.checkRole], wolves: [k.loneKnife] }, joins: { wolves: [k.packKnife] }, mimicGives: [k.checkRole], feature: [k.checkRole] }),
  /** 盗宝大师：不认识狼队，狼队也不认识他。只能用在有底牌的板子。 */
  treasureMaster: new WolfRole({ night: { treasureMaster: [k.pickCard], wolves: [k.loneKnife] }, skills: [k.maskedStand], feature: [k.pickCard], usesBuried: true }),
  /** 狼鸦之爪：狼队知道他是谁。狼不多了才进狼队，并得到觉醒爪击。 */
  ravenClaw: new WolfRole({ night: { wolves: [], ravenClaw: [k.ravenJoin] }, joins: { wolves: [k.packKnife] }, mimicGives: [k.ravenClaw], feature: [k.ravenClaw] }),
  /** 假面 */
  masker: new WolfRole({ night: { masker: [k.peek, k.mask], wolves: [k.loneKnife] }, joins: { wolves: [k.packKnife] }, immune: ['poison'], mimicGives: [k.peek, k.mask], feature: [k.mask] }),

  /** 咒狐：第三方。刀不死，查出来是好人但会出局；别人达成获胜条件时他还在场，就是他赢。 */
  curseFox: new ThirdPartyRole(FOX, { joins: { curseFox: [] }, seenAs: GOOD, skills: [k.divined], mimicGives: [k.divined], wins: ['foxSurvives'], settlesLast: true }),
} satisfies Record<string, Role>;

export type RoleName = keyof typeof roles;
