import { MIMICS, nameOn, sheriffRuns, wolfCanGuard, wordsOn, type Board, type Lang, type Text } from '../shared/boards.ts';
import type { RoomView, SpeakingFrom, WolfGuard } from '../shared/protocol.ts';

/** One line about a role. `with` leaves it out unless one of these roles is on the same board. */
interface Point extends Text {
  with?: string[];
  /** Not where everyone guesses their own role: there every wolf kills with the pack. */
  usual?: true;
}
const p = (zh: string, en: string, ...withRoles: string[]): Point => ({ zh, en, ...(withRoles.length ? { with: withRoles } : {}) });
const usual = (zh: string, en: string): Point => ({ zh, en, usual: true });

/*
 * Everything here describes what the engine really does (engine/src/content), not the usual rules of other
 * tables. When the engine changes a rule, change the line here too.
 */

const twoCards: Text = {
  zh: '每人两张牌、两条命。天黑前自己决定先用哪张，掉了第一张就用第二张，两张都掉才出局。夜里掉牌的人，第二天照常发言和投票。',
  en: 'Everyone has two cards, so two lives each. Before nightfall you decide which card goes first. Lose it and you play the second; lose both and you are out. Whoever loses a card at night still speaks and votes the next day.',
};

/** What makes each preset special. A board without a text here fails `tests/guide.test.ts`. */
export const boardIntros: Record<string, Text> = {
  classic: { zh: '最经典的 12 人板子，没有特殊狼人，适合新手和第一次一起玩的人。', en: 'The standard 12-player set. No special wolves, so it is a good first game.' },
  classicMixed: { zh: '预女猎白里有一个平民换成混血儿。混血儿第一夜选一个榜样，榜样赢，混血儿就赢。', en: 'Classic 12 with one villager replaced by the Half-Blood, who picks an idol on night 1 and wins with that player.' },
  wolfKing: { zh: '狼王出局能带走一人，好人有守卫挡刀。女巫和守卫要小心，别守到、救到同一个人。', en: 'The Wolf King takes someone along on the way out, and the Guard blocks kills. The Witch and the Guard must not protect the same player.' },
  magician: { zh: '魔术师每晚可以交换两个人的号码，当晚对他们用的技能都会落到另一个人身上。', en: 'The Magician can swap two seat numbers each night, so skills aimed at one player land on the other.' },
  dreamer: { zh: '摄梦人每晚让一个人梦游，当晚谁都伤不到他，但连续两晚梦游就出局。摄梦人夜里出局，梦游的人也跟着出局。', en: 'The Dreamer makes one player sleepwalk each night. Nothing can hurt them that night, but two nights in a row remove them. If the Dreamer dies at night, the sleepwalker dies too.' },
  beauty: { zh: '狼美人出局会带走被魅惑的人。骑士决斗狼美人，就不会有人殉情。', en: 'When the Wolf Beauty leaves, the charmed player dies too. A Knight\'s duel is the way to stop that.' },
  gargoyle: { zh: '石像鬼不认识狼队，但能查到每个人的具体身份。守墓人能知道放逐对了没有。', en: 'The Gargoyle does not know the pack but sees exact roles. The Gravekeeper learns whether each exile was right.' },
  awakenedGargoyle: { zh: '开局只有三狼，第一夜会有一个坐在狼人旁边的好人被变成狼人，所以好人有五个神职。', en: 'Only three wolves at first, but on night 1 a good player sitting beside a wolf is turned. The good side gets five specials.' },
  mirror: { zh: '没有预言家。魔镜少女能查具体身份，觉醒隐狼能模仿别人的身份来骗她。', en: 'No Seer. The Mirror Girl sees exact roles, and the Hidden Wolf can copy someone\'s role to fool her.' },
  mechArmor: { zh: '15 人，没有预言家。机械狼和装甲狼都不认识狼队，各能模仿一个人、学会他的技能，机械狼先学，装甲狼后学。小狼都出局后，机械狼先带刀，他也出局了才轮到装甲狼。学了摄梦的狼和摄梦人同一晚选到同一个人，那个人当晚就出局。', en: '15 players and no Seer. The Mech Wolf and the Armor Wolf do not know the pack. Each may copy one player and learn that skill, the Mech Wolf first. Once the pack is gone the Mech Wolf kills, and the Armor Wolf only after that. When a wolf who learned to dream and the Dreamer pick the same player in one night, that player leaves that night.' },
  treasure: { zh: '共 15 张牌，12 人上场，扣下的三张底牌都归盗宝大师：一张神、一张平民、一张小狼。他每晚选一张当身份，每晚都要换。所以五个神里有一个不在场，只有盗宝大师知道是哪一个。没有预言家和女巫，通灵师查具体身份，毒师只有毒药。', en: '15 cards for 12 players. The three spare ones belong to the Treasure Master: a special, a villager and a Werewolf. He picks one each night, and must change every night. So one of the five specials is missing, and nobody else knows which. No Seer and no Witch: the Psychic sees exact roles, and the Poisoner only has poison.' },
  lampSeer: { zh: '两位预言家看身份时，随机显示为「预言家 1」和「预言家 2」。其中一位是灯影预言家，查到的结果全是反的。', en: 'Two players see themselves as Seer 1 and Seer 2, at random. One of them is the Shadow Seer, whose results are all reversed.' },
  bloodMoon: { zh: '血月使徒自爆，当晚好人的技能全部失效，狼人刀完人就天亮。猎魔人不怕毒药，可以在夜里狩猎狼人。', en: 'When the Blood Moon self-destructs, no good skill works that night, and day breaks after the wolves\' kill. The Demon Hunter is immune to poison and hunts wolves at night.' },
  nightmare: { zh: '梦魇每晚最先行动，让一个人当晚用不了技能。', en: 'The Nightmare acts first every night and stops one player from using a skill.' },
  detective: { zh: '没有预言家。侦探可以翻牌，代替大家决定当天谁出局，之后警犬能帮忙。怪盗狼王有一次顶盾。', en: 'No Seer. The Detective can reveal and decide alone who leaves that day, then the Police Dog helps. The Phantom Wolf has one shield.' },
  dance: { zh: '从第二夜起，舞者每晚选三个人进舞池，人数少的阵营出局。假面用面具把结果反过来。', en: 'From night 2 the Dancer picks three players to dance, and the smaller side leaves. The Masked Wolf uses a mask to twist the result.' },
  merchant: { zh: '奇迹商人第一夜送出一个技能，收到的人是幸运儿。送到狼人手里，商人自己出局。', en: 'On night 1 the Merchant gives a skill away, and whoever gets it is the Lucky One. If it goes to a wolf, the Merchant leaves.' },
  guessRoles: {
    zh: '每个人只看得到下家的身份，自己的看不到。从白天开始，第一天发言两轮：第一轮随便说，第二轮每人必须告诉下家一个身份，真假都可以，然后投票。夜里觉得自己是谁，叫到时再睁眼。',
    en: 'You only see the next player\'s role, never your own. The day comes first, and day 1 has two rounds of talk: speak freely, then everyone tells the next player a role, true or false. Then all vote. At night, open your eyes when you think your role is called.',
  },
  dualIdentity: { zh: `9 个人，${twoCards.zh}每局至少有两个金宝宝。`, en: `9 players. ${twoCards.en} Every game has at least two Golden Babies.` },
  dualIdentitySix: { zh: `6 个人，${twoCards.zh}每局至少有一个金宝宝，没有人会拿到两张狼人牌。`, en: `6 players. ${twoCards.en} Every game has at least one Golden Baby, and nobody gets two wolf cards.` },
};

/** A custom board with two cards each needs the same explanation as the preset. */
export const introOf = (board: Board): Text | undefined => boardIntros[board.id] ?? (board.cardsEach > 1 ? twoCards : undefined);

const winNormal: Text = {
  zh: '狼人全部出局，好人赢。平民全部出局，或者神职全部出局，狼人赢。夜里先算狼刀。',
  en: 'Good wins when every wolf is out. Wolves win when all villagers or all specials are out. At night the wolves\' kill counts first.',
};
const winTwoCards: Text = {
  zh: '场上没有狼人牌了，或者连续 3 个平安夜，好人赢。有人掉一张牌，就不算平安夜。金宝宝全部出局，狼人赢。',
  en: 'Good wins when no wolf card is left in play, or after 3 quiet nights in a row. A night when anyone loses a card is not quiet. Wolves win when every Golden Baby is out.',
};
/** The badge follows the engine's default for the number of players. */
const sheriff = (small: boolean): Text => ({
  zh: `警长放逐投票算 1.5 票。竞选时有狼人自爆${small ? '一次' : '两次'}，警徽就没了。`,
  en: `The sheriff\'s exile vote counts 1.5. ${small ? 'One self-destruct' : 'Two self-destructs'} during the election destroy${small ? 's' : ''} the badge.`,
});

const guessRules: { title: Text; text: Text }[] = [
  { title: { zh: '白天', en: 'By day' }, text: { zh: '没有警长。只有第一天发言两轮，大家自己轮流说，法官只随机定谁先发言和顺逆时针。每天说完都投票放逐一人。', en: 'There is no sheriff. Only day 1 has two rounds of talk. You keep track of them yourselves: the judge only draws who starts and which way it goes. Every day ends with an exile vote.' } },
  {
    title: { zh: '夜里睁眼', en: 'Waking up at night' },
    text: {
      zh: '觉得自己是谁，叫到时睁眼，在手机上点「睁眼」，马上知道猜对没有。每个身份有 10 秒睁眼，倒数完才轮到猜对的人行动。一局只能睁一次。猜对了，以后每晚照常行动。猜错了马上算出局，天亮时公布，当晚别人还能刀你、查验你、对你用技能，守护和解药都救不了。不睁眼就没有技能，但还是可能被刀、被毒。夜里出局的人都没有遗言。',
      en: 'When you think your role is called, open your eyes and tap the button. You learn at once whether you were right. Each role has 10 seconds to wake, and those who were right act after the countdown. You get one try a game. If you are right, you have the skill on every later night too. If you are wrong, you are out, which is announced at daybreak. Others can still kill you, check you or use skills on you that night, but neither guard nor antidote helps. If you stay asleep you have no skill, and can still be killed or poisoned. Whoever leaves at night has no last words.',
    },
  },
  { title: { zh: '狼人怎么猜', en: 'How wolves guess' }, text: { zh: '不用猜自己是哪一种狼，叫「狼人」时睁眼就算猜对，手机会告诉你具体身份。石像鬼、觉醒隐狼、装甲狼、假面和狼鸦之爪也一样，猜对后和狼队一起刀人，自己的技能照旧。狼人自己单独的步骤只叫已经猜对的人，别人不要睁眼。', en: 'You need not know which kind of wolf you are. Waking when the wolves are called is right, and your phone then tells you which one. This goes for the Gargoyle, Hidden Wolf, Armor Wolf, Masked Wolf and Raven Claw too: they kill with the pack and keep their own skill. When a special wolf is called alone, only a wolf who already guessed right wakes.' } },
  { title: { zh: '白天才有技能的角色', en: 'Roles that act by day' }, text: { zh: '骑士、白痴、熊、咒狐这些角色夜里没有事做，法官也会叫一次。睁眼猜对了，就知道自己是谁，以后技能才有用。平民和羊驼不会叫到。', en: 'The judge also calls roles with nothing to do at night, such as the Knight, Idiot, Bear and Cursed Fox. Wake and be right, and from then on your skill works. Villagers and the Alpaca are never called.' } },
  { title: { zh: '没有猜对的人', en: 'Until you wake as the right role' }, text: { zh: '什么技能都没有：猎人不能开枪，白痴不能翻牌，熊不会咆哮，咒狐会被刀死，舞者和猎魔人也怕毒药。狼人不能自爆，也没有刀。狼队只看得到已经猜对的狼人。', en: 'You have no skill at all: a Hunter cannot shoot, an Idiot cannot reveal, the Bear stays silent, wolves can kill the Cursed Fox, and poison works on the Dancer and Demon Hunter. A wolf has no knife and cannot self-destruct. The pack only sees wolves who woke up too.' } },
];

const treasureRule: { title: Text; text: Text } = {
  title: { zh: '第一夜和底牌', en: 'Night 1 and the spare cards' },
  text: {
    zh: '第一夜狼人只互相认识，不能刀人，第二夜起才刀。毒师第一夜就能用毒。底牌在发牌时随机扣下，一定是一神、一民、一小狼，狼王一定在场。扣下的神每晚照样会叫到，免得大家知道谁不在。',
    en: 'On night 1 the wolves only meet. They kill from night 2. The Poisoner may use the poison on night 1. The spare cards are drawn when the cards are dealt: always one special, one villager and one plain Werewolf, so the Wolf King is always in. The missing special is still called every night, so that nobody can tell.',
  },
};

/** The host picks one of these in the room settings. */
export const wolfGuardRules: Record<WolfGuard, { name: Text; text: Text }> = {
  blocks: { name: { zh: '盾毒', en: 'Blocks' }, text: { zh: '守住的人不会被毒死。', en: 'Poison does nothing to the guarded player.' } },
  bounces: { name: { zh: '弹毒', en: 'Bounces' }, text: { zh: '守住的人不会被毒死，毒弹回去，下毒的人出局。', en: 'The guarded player is safe, and whoever used the poison is out instead.' } },
};
const wolfGuardRule = (rule?: WolfGuard): { title: Text; text: Text } => {
  const { name, text } = wolfGuardRules[rule ?? 'blocks'];
  // Outside a room nothing has been picked yet.
  const open = rule ? { zh: '', en: '' } : { zh: '房主开局前可以改成弹毒。', en: ' The host can make it bounce back instead.' };
  return {
    title: { zh: '机械守卫和毒药', en: 'Mimicked Guard and poison' },
    text: { zh: `狼人模仿了守卫，就是机械守卫。${name.zh}：${text.zh}${open.zh}`, en: `When a wolf has mimicked the Guard. ${name.en}: ${text.en}${open.en}` },
  };
};

/** The host picks one of these in the room settings. Left is clockwise: the seat with the next higher number. */
export const speakingRules: Record<SpeakingFrom, { name: Text; text: Text }> = {
  sheriff: {
    name: { zh: '警左警右', en: 'Next to the sheriff' },
    text: { zh: '每天由警长选，从自己的左边或右边开始发言，警长最后。', en: 'Every day the sheriff picks: the talk starts on their left or right, and they speak last.' },
  },
  dead: {
    name: { zh: '死左死右', en: 'Next to who died' },
    text: {
      zh: '昨晚只有一人出局时，警长选从死者的左边或右边开始发言，没有警长就随机一边。平安夜或多人出局，还是警左警右。警长最后发言。',
      en: 'When exactly one player left last night, the sheriff picks: the talk starts on the left or right of that player. Without a sheriff the side is random. If nobody or several left, it starts next to the sheriff. The sheriff speaks last.',
    },
  },
};
const speakingRule = (rule?: SpeakingFrom): { title: Text; text: Text } => {
  const { name, text } = speakingRules[rule ?? 'sheriff'];
  const open = rule ? { zh: '', en: '' } : { zh: '房主开局前可以改成死左死右。', en: ' The host can make it start next to whoever died instead.' };
  return { title: { zh: '发言顺序', en: 'Speaking order' }, text: { zh: `${name.zh}：${text.zh}${open.zh}`, en: `${name.en}. ${text.en}${open.en}` } };
};

/** What the host of a room picked. */
export type Picked = Pick<RoomView, 'wolfGuard' | 'speakingFrom'>;

/** Win conditions, the mimicked Guard, the speaking order and the badge, each with its heading. Without `picked` it is not about one room. */
export const boardRules = (board: Board, picked?: Picked): { title: Text; text: Text }[] => [
  { title: { zh: '怎么赢', en: 'How to win' }, text: board.cardsEach > 1 ? winTwoCards : winNormal },
  ...(board.buries ? [treasureRule] : []),
  ...(wolfCanGuard(board) ? [wolfGuardRule(picked?.wolfGuard)] : []),
  ...(sheriffRuns(board) ? [speakingRule(picked?.speakingFrom)] : []),
  ...(board.guess ? guessRules : [{ title: { zh: '警长', en: 'Sheriff' }, text: sheriff(board.players < 12) }]),
];

/** What is not on the card itself. The short text on the card comes from `skillText`. */
export const rolePoints: Record<string, Point[]> = {
  wolf: [
    p('狼队选的人不一样时，票多的算，一样多就随机。', 'If the pack disagrees, the most picks decide. A tie is random.'),
    p('可以不刀人，也可以刀自己或队友。', 'The pack may kill nobody, or one of its own.'),
    p('选好后点「确定」。睁眼的狼人都确定了，手机就显示今晚刀谁，之后不能再改。时间到了还有人没确定，按当时的选择算。', 'Confirm your choice. Once every wolf who is awake has, your phones show whom you kill, and it cannot be changed. If time runs out first, the choices made by then count.'),
    p('自爆可以在竞选警长或发言时用。之后可以留遗言，然后天黑，当天不投票。', 'Self-destruct works during the election or the talk. You may leave last words, then night falls without a vote.'),
  ],
  wolfKing: [
    p('中刀、被放逐、被枪带走时，都可以带人。', 'Works after a kill at night, an exile or a shot.'),
    p('殉情时不能带人。', 'Cannot take anyone when you die of the Wolf Beauty\'s charm.', 'wolfBeauty'),
    p('被骑士决斗出局时不能带人。', 'Cannot take anyone after losing a Knight\'s duel.', 'knight'),
    p('被猎魔人狩猎出局时不能带人。', 'Cannot take anyone when the Demon Hunter hunts you.', 'witcher'),
    p('因为摄梦人出局时不能带人。手机只说你被毒或被梦亡，不说是哪一个。', 'Cannot take anyone when you leave because of the Dreamer. The phone says poison or a dream, but not which.', 'dreamer'),
    p('被侦探指定出局时不能带人。', 'Cannot take anyone when the Detective names you.', 'detective'),
    p('被恐惧的那一夜出局，不能带人。', 'Cannot take anyone if you die on a night you were blocked.', 'nightmare'),
    p('你出局时游戏已经分出胜负，就不再带人。', 'If the game is decided when you leave, no one is taken along.'),
  ],
  wolfBeauty: [
    p('魅惑只管到下一次天黑，每晚要重新选。被魅惑的人不知道。', 'A charm lasts until the next nightfall, so choose again each night. The charmed player is not told.'),
    p('殉情的人不能开枪，守护和解药也挡不住。', 'Whoever dies of the charm cannot shoot, and neither guard nor antidote helps.'),
    p('不能自爆，狼队也不能刀狼美人。', 'Cannot self-destruct, and the pack cannot kill the Wolf Beauty.'),
  ],
  nightmare: [
    p('可以不用，不能选自己，也不能连续两晚选同一个人。', 'You may skip it. Never yourself, and never the same player twice in a row.'),
    p('第一夜还不认识队友。恐惧到队友，整个狼队当晚都不能刀人。', 'On night 1 you do not know the pack yet. Block a teammate and the whole pack cannot kill that night.'),
    p('第二夜起不能恐惧狼队友。', 'From night 2 you cannot block a teammate.'),
    p('猎人被恐惧的那一夜出局，不能开枪。', 'A Hunter who dies on the night you block them cannot shoot.', 'hunter'),
    p('恐惧对混血儿无效。', 'Does not work on the Half-Blood.', 'lonelyGirl'),
  ],
  bloodMoon: [
    p('自爆时会翻牌。当晚只叫狼人睁眼，刀完人就天亮。', 'The self-destruct reveals your role. Only the wolves wake that night, and day breaks after their kill.'),
    p('猎人在那一夜出局，不能开枪。', 'A Hunter who dies that night cannot shoot.', 'hunter'),
    p('最后一个狼人是你时，被放逐会翻牌，但先留在场上。当晚你还能刀一人，天亮才出局。', 'If you are the last wolf when exiled, you reveal but stay. You can kill once more that night and leave at daybreak.'),
    p('多刀的那一晚，好人的技能照常能用。这一刀刚好让狼人达到获胜条件，狼人就赢。', 'Good skills work as usual on that extra night. If your kill is what the wolves still needed to win, they win.'),
    p('只有被放逐才能多刀。最后一个狼人自爆，好人马上赢。', 'Only an exile gives the extra kill. If the last wolf self-destructs, good wins at once.'),
  ],
  phantomKing: [
    p('顶盾期间，狼刀、毒药、开枪、放逐都不会让你出局。', 'While the shield is up, no kill, poison, shot or exile removes you.'),
    p('顶盾时被放逐，会翻牌，但留在场上，当天没有人出局。', 'If you are exiled while shielded, you reveal but stay, and nobody leaves that day.'),
    p('顶盾时被侦探指定也一样，警犬当晚没有技能。', 'The same goes when the Detective names you, and the Police Dog gets no skill that night.', 'detective'),
    p('顶盾用过、那一天也过完以后，才可以自爆。', 'You may self-destruct only after the shield has been used and that day is over.'),
  ],
  awakenedGargoyle: [
    p('必须选。时间到了没选，系统随机选。', 'You have to choose. If time runs out, the pick is random.'),
    p('你自己也是狼人，所以坐在你旁边的好人也可以选。', 'You are a wolf too, so the good players beside you count.'),
    p('被转化的人第一夜照原来的身份行动。他不和狼队见面，不能自爆，原来的技能照用。', 'The turned player still acts as before on night 1, never meets the pack, cannot self-destruct, and keeps the old skill.'),
    p('其他狼人都出局后，被转化的人失去原来的技能，改为每晚刀人。', 'Once all other wolves are out, the turned player loses that skill and kills every night instead.'),
    p('好人要赢，被转化的人也要出局。', 'For good to win, the turned player must be out too.'),
    p('第二夜起，预言家查被转化的人是狼人。', 'From night 2 the Seer sees the turned player as a wolf.', 'seer'),
  ],
  gargoyle: [
    p('不能查自己，也不能重复查同一个人。', 'Cannot check yourself or anyone twice.'),
    p('不能自爆。', 'Cannot self-destruct.'),
    p('预言家查你是狼人。', 'The Seer sees you as a wolf.', 'seer'),
    usual('最后一个狼队友白天出局，你当晚就能刀人；夜里出局，下一夜才能刀。刀人以后照样可以查验。', 'If the last of the pack leaves by day, you can kill that night. If at night, from the next one. You can still check roles.'),
  ],
  hiddenWolf: [
    p('哪一夜都可以模仿，也可以不模仿，当场看到对方的身份。', 'Mimic on any night, or never. You see that player\'s role at once.'),
    p('不管模仿谁，你都算狼人。', 'Whoever you mimic, you still count as a wolf.'),
    p('模仿以后，魔镜少女查你，看到的是你模仿的身份。', 'After that, the Mirror Girl sees the role you copied.', 'mirror'),
    p('不能自爆。', 'Cannot self-destruct.'),
    p('装甲狼也模仿过别人，你模仿他，就得到他模仿来的身份和技能。他还没模仿过，就当作你模仿了狼人。', 'If the Armor Wolf has copied someone, copying them gives you that role and skill. If not, it counts as copying a Werewolf.', 'armorWolf'),
    p('小狼都出局后你先带刀，不用等装甲狼出局。', 'Once the pack is out you are the first to kill, even while the Armor Wolf is still in.', 'armorWolf'),
    usual('最后一个狼队友夜里出局，你下一夜才能刀人。', 'If the last of the pack leaves at night, you kill from the next night.'),
  ],
  armorWolf: [
    p('哪一夜都可以模仿，也可以不模仿，当场看到对方的身份。你和觉醒隐狼可以模仿同一个人。', 'Mimic on any night, or never. You see that player\'s role at once. You and the Hidden Wolf may copy the same player.'),
    p('不管模仿谁，你都算狼人。', 'Whoever you mimic, you still count as a wolf.'),
    p('你、觉醒隐狼和小狼互相都不认识。', 'You, the Hidden Wolf and the pack do not know each other.'),
    p('模仿以后，魔镜少女查你，看到的是你模仿的身份。', 'After that, the Mirror Girl sees the role you copied.', 'mirror'),
    p('不能自爆。', 'Cannot self-destruct.'),
    p('觉醒隐狼也模仿过别人，你模仿他，就得到他模仿来的身份和技能，同一晚刚模仿的也算。他还没模仿过，就当作你模仿了狼人。', 'If the Hidden Wolf has copied someone, even that same night, copying them gives you that role and skill. If not, it counts as copying a Werewolf.', 'hiddenWolf'),
    usual('小狼和觉醒隐狼都出局后你才能刀人。最后一个是夜里出局的，你下一夜才能刀。', 'You kill only once the pack and the Hidden Wolf are out. If the last of them leaves at night, you kill from the next night.'),
  ],
  treasureMaster: [
    p('你算狼人，但不认识狼队，狼队也不认识你。小狼和狼王都出局后，你才能刀人，不管当晚选哪张牌。', 'You count as a wolf, but you and the pack do not know each other. Once the whole pack is out you kill, whichever card you picked.'),
    p('每晚必须选，不能和昨晚一样。时间到了没选，系统随机选。', 'You have to pick every night, never last night\'s card. If time runs out, the pick is random.'),
    p('选好点「确定」，马上能用这张牌的技能。只在当晚和第二天有效。', 'Confirm, and you can use the card\'s skill at once. It lasts for that night and the next day.'),
    p('通灵师查你，看到的是你当晚选的身份。', 'The Psychic sees the card you picked that night.', 'mirror'),
    p('选摄梦人：再选上次摄过的人，他就梦亡。中间换几晚牌都算。系统代选也算。', 'As the Dreamer, choosing the same player as on your previous dream removes them, even after several nights on other cards. Random picks count too.', 'dreamer'),
    p('选毒师：整局只有一瓶毒药，用过以后再选毒师也没有。', 'As the Poisoner you have one poison for the whole game, however often you pick the card.', 'poisoner'),
    p('选蒙面人：夜里要出局时，等大家发完言才走，翻出来的是蒙面人。你是最后一狼时，白天被放逐也留在场上，下一夜多一刀。', 'As the Masked Man you stay until the talk is over if you would leave at night, and then the Masked Man is what you reveal. As the last wolf you also survive an exile, and get an extra kill the next night.', 'maskedMan'),
    p('选小狼或平民没有技能，只用来骗通灵师。不能自爆。', 'The Werewolf and the villager have no skill. They only fool the Psychic. You cannot self-destruct.'),
  ],
  masker: [
    p('每晚先查一个人在不在舞池，再决定给谁戴面具。', 'Each night, first check whether one player is dancing, then choose who wears the mask.'),
    p('可以给自己戴，不能连续两晚给同一个人。', 'You may wear it yourself, but never the same player twice in a row.'),
    p('面具只在舞池里有用，不影响查验。', 'The mask only matters in the dance. Checks are not affected.'),
    p('不怕毒药，不能自爆。', 'Immune to poison. Cannot self-destruct.'),
    usual('最后一个狼队友夜里出局，你下一夜才能刀人。', 'If the last of the pack leaves at night, you kill from the next night.'),
  ],
  whiteWolfKing: [
    p('竞选警长时、发言时都可以。不想带人，就用普通的自爆。两个人都有遗言。', 'Works during the election and the talk. To take nobody, use the plain self-destruct. You both have last words.'),
    p('被你带走的猎人可以开枪。', 'A Hunter you take along can still shoot.', 'hunter'),
    p('被放逐、中刀、被毒出局时，都不能带人。', 'You cannot take anyone when you are exiled, killed or poisoned.'),
    p('他被觉醒守卫守着，你就带不走他，看起来和普通自爆一样。', 'If the Awakened Guard protects that player, they stay, and it looks like a plain self-destruct.', 'awakenedGuard'),
  ],
  awakenedWhiteWolfKing: [
    p('被引爆的人有遗言，被他带走的人也有。之后天黑，当天不投票。', 'Whoever you pick has last words, and so has the player they take. Then night falls without a vote.'),
    p('大家只看到他被引爆，不知道他是什么身份。', 'Everyone sees who was blown up, and nobody learns the role.'),
    p('被引爆的猎人不能再开枪，只能带走一人。', 'A Hunter picked this way takes one player, but has no extra shot.', 'hunter'),
    p('白天发言时，要先用过引爆，才能普通自爆。竞选警长时可以直接自爆，但不能带人。', 'During the talk you can only self-destruct after using this skill. During the election you can at any time, taking nobody.'),
    p('他被觉醒守卫守着，引爆就失败，次数也算用掉。', 'If the Awakened Guard protects that player, nothing happens and your one use is gone.', 'awakenedGuard'),
  ],
  wolfWitch: [
    p('和狼队一起刀人，之后单独睁眼查验。可以重复查同一人，也可以不查。', 'You kill with the pack, then wake alone to check. You may repeat a player or skip it.'),
    p('守护和解药都救不了被查出局的纯白之女。', 'Neither guard nor antidote saves the Pure Lady from this.', 'pureLady'),
  ],
  pureLady: [
    p('第一夜只查身份，不会让人出局。', 'On night 1 you only learn the role. Nobody leaves.'),
    p('守护和解药都救不了被你查出局的狼人。可以重复查同一人，也可以不查。', 'Neither guard nor antidote saves a wolf you find. You may repeat a player or skip it.'),
    p('觉醒隐狼模仿了好人，你查到的是那个身份，他不会出局。', 'A Hidden Wolf who copied a good role shows that role and stays in.', 'hiddenWolf'),
  ],
  awakenedGuard: [
    p('什么死法都挡得住：狼刀、毒药、殉情、放逐、开枪、自爆都算。可以守自己。', 'Nothing can remove that player: no kill, poison, charm, exile, shot or self-destruct. You may pick yourself.'),
    p('狼人自爆被守住，自爆失败，游戏继续，但大家知道他是狼人。', 'A wolf who self-destructs under your shield stays in and the game goes on, but everyone knows it is a wolf.'),
    p('夜里没有守，白天发言时可以点「技能」来守。大家不知道。平票后再发言时不能用。', 'If you skipped the night, tap Skill during the talk. Nobody is told. Not during the talk after a tie.'),
    p('他又被女巫用解药救，也没事。', 'The Witch\'s antidote on the same player does no harm.', 'witch'),
  ],
  crow: [
    p('可以诅咒自己，也可以不用。', 'You may curse yourself, or skip it.'),
    p('这一票在平票后再投时也算，竞选警长时不算。你当晚出局了，这一票照样算。', 'The vote also counts in the second round after a tie, but not in the election. It counts even if you die that night.'),
    p('没有人投他，这一票也算。投票结果里会写 +1。', 'It counts even if nobody votes for that player. The result shows it as +1.'),
  ],
  foxKit: [
    p('法官每晚都会叫你，但一局只能用一次。', 'You are called every night, but can use it only once.'),
    p('迷惑到狼人，所有狼人当晚都不能刀人。你不会知道有没有迷惑到。', 'Bewitch any wolf and no wolf can kill that night. You are not told whether it worked.'),
    p('迷惑到狼美人，她当晚也不能魅惑。', 'The Wolf Beauty cannot charm on that night either.', 'wolfBeauty'),
  ],
  pufferfish: [
    p('平票时，两轮投过你的人都会被带走，他们都有遗言。', 'After a tie, everyone who voted for you in either round leaves, with last words.'),
    p('被放逐时也能用。没有人投你就不能用。', 'Works even if you are exiled. Not if nobody voted for you.'),
    p('夜里中刀出局，天亮时会翻牌，狼美人当天带不走人。', 'If the wolves kill you at night, you reveal at daybreak, and the Wolf Beauty takes nobody that day.', 'wolfBeauty'),
    p('被你带走的狼美人，照样会带走被魅惑的人。', 'A Wolf Beauty you take still takes the charmed player.', 'wolfBeauty'),
    p('同时带走最后的平民和最后的狼人，狼人赢。', 'If the last villagers and the last wolves leave together, the wolves win.'),
  ],
  whiteCat: [
    p('不管因为什么出局都会翻牌，不能不用。', 'It works whatever would remove you, and you cannot skip it.'),
    p('夜里出局，天亮发完言就走，不能投票。白天出局，留到下一个白天，投票后才走。', 'If it happens at night, you leave right after the talk, before the vote. If by day, you stay until after the next day\'s vote.'),
    p('留下的时候谁都选不中你：不能被投，狼刀、毒药、开枪和别的技能也都不能选你。', 'While you stay, nobody can pick you: not in a vote, not with a kill, poison, shot or any other skill.'),
    p('白天有狼人自爆，你当天就跟着出局。最后出局时有遗言。', 'If a wolf breaks off the day, you leave right after. You have last words in the end.'),
  ],
  bear: [
    p('按天亮前的座位算：你当晚出局了，旁边有狼人也照样咆哮。', 'It goes by who was there before the night is settled: if you die that night next to a wolf, the Bear still growls.'),
    p('旁边的人出局了，就看再过去的那一个。', 'When a neighbour is out, the next living player counts.'),
    p('你出局以后，每天都公布没有咆哮。', 'After you are out, the judge says every day that the Bear does not growl.'),
    p('你被转化了，也只看旁边有没有别的狼人。', 'If you are turned, only wolves next to you count.', 'awakenedGargoyle'),
    p('觉醒隐狼模仿了好人，就不算狼人。他模仿了你，就有两只熊，有一只旁边有狼人就咆哮。', 'A Hidden Wolf who copied a good role does not count as a wolf. If they copied you there are two Bears, and one next to a wolf is enough.', 'hiddenWolf'),
  ],
  eclipseConsort: [
    p('好人对他用的技能，都改成用在自己身上。例如女巫毒他，出局的是女巫；预言家查他，查到的是自己。', 'Good skills used on that player land on whoever used them. The Witch who poisons them dies. The Seer who checks them sees their own result.'),
    p('弹回以后，你下一晚才知道，技能也就没有了。', 'Once a skill has bounced, you learn it the next night, and you have no skill any more.'),
    p('可以封锁自己或队友，也可以不用。不能连续两晚封锁同一人。', 'You may lock yourself or a teammate, or skip it. Never the same player twice in a row.'),
    p('解药照样有效。', 'The antidote still works.', 'witch'),
    p('未明之雾照样有效。', 'The mist still works.', 'alchemist'),
  ],
  ravenClaw: [
    usual('狼队知道你是谁，你不知道他们。', 'The pack knows you. You do not know them.'),
    p('两只狼里包括你自己。', 'You count as one of the two.'),
    usual('入队后，每晚和狼队一起刀人。', 'Once you join, you kill with the pack.'),
    p('爪击可以留到以后的夜晚。什么都限制不了：守卫、解药、摄梦、未明之雾、子狐都不行。', 'You may keep the claw for a later night. Nothing limits it: not the guard, antidote, dream, mist or Fox Kit.'),
    p('觉醒守卫挡得住爪击。', 'The Awakened Guard does stop the claw.', 'awakenedGuard'),
    p('不能自爆。', 'Cannot self-destruct.'),
    p('法老之蛇救不了被爪击的人。', 'The snake does not save whoever you claw.', 'alchemist'),
  ],
  sequencePrince: [
    p('只能在当天第一次投票后用。平票后再投的那一次，不能用。', 'Only after the first vote of a day, not after the vote that follows a tie.'),
    p('你发言时，狼人不能自爆。', 'Wolves cannot self-destruct while you speak.'),
    p('翻牌后还留在场上。是警长也不用交警徽。', 'You stay in after the reveal, and a sheriff keeps the badge.'),
  ],
  alchemist: [
    p('未明之雾：狼人不选，就随机刀三人中的一个。', 'Mist: if the wolves do not choose, one of the three is picked at random.'),
    p('法老之蛇还在时，白天先发言，投票前才公布昨夜。', 'While you still have the snake, the day begins with the talk, and the night is announced before the vote.'),
    p('公布前你有 10 秒可以用蛇，看得到谁中刀。大家不知道你救了谁。', 'Before that you have 10 seconds to use it, and you see who was attacked. Nobody is told whom you saved.'),
    p('只有第一天能救自己。', 'You can save yourself only on day 1.'),
    p('只救中刀的人，救不了被毒的人。', 'It saves only from the wolves, not from poison.', 'witch'),
    p('摄梦人让他连续梦游两晚，蛇也救不了。', 'It does not save a player the Dreamer picked two nights in a row.', 'dreamer'),
  ],
  alpaca: [],
  curseFox: [
    p('不算好人，也不算狼人。预言家查你是好人，但你会出局。', 'You are neither good nor a wolf. The Seer sees you as good, but you leave.', 'seer', 'merchant'),
    p('灯影预言家查你，你不会出局。', 'The Shadow Seer\'s check does not remove you.', 'lampSeer'),
    p('被毒、被放逐、被枪带走，都会出局。', 'Poison, an exile or a shot still removes you.'),
    p('同一夜出局时，算你最后一个出局。那一夜分出胜负，还是你赢。', 'If you leave on the same night that decides the game, you count as the last to go, so you still win.'),
  ],
  seer: [
    p('可以不查，也可以在不同的夜里重复查同一个人。', 'You may skip it, or check the same player again on another night.'),
    p('查混血儿永远是好人。', 'The Half-Blood always shows as good.', 'lonelyGirl'),
    p('查被转化的人，第一夜是好人，第二夜起是狼人。', 'The turned player shows as good on night 1 and as a wolf from night 2.', 'awakenedGargoyle'),
    p('你的身份随机显示为「预言家 1」或「预言家 2」。你也可能是灯影预言家，自己分不出来。', 'Your role shows as Seer 1 or Seer 2, at random. You may be the Shadow Seer instead, and you cannot tell.', 'lampSeer'),
    p('身份已经公开的人不能查。', 'You cannot check someone whose role is already public.', 'lampSeer'),
  ],
  witch: [
    p('解药只能救当晚中刀的人。用掉以后，就看不到谁中刀了。', 'The antidote only saves tonight\'s victim of the wolves. Once it is used, you no longer see who was attacked.'),
    p('同一个人又被守护又被解药救，还是会出局。', 'A player who is both guarded and saved with the antidote still dies.', 'guard', 'merchant'),
    p('魔术师换过号码时，你看到的是狼队选的号码，不一定是真正中刀的人。', 'If the Magician swapped seats, you see the number the pack chose, which may not be who was hit.', 'magician'),
    p('毒药对猎魔人无效。', 'Poison does nothing to the Demon Hunter.', 'witcher'),
    p('毒药对舞者无效。', 'Poison does nothing to the Dancer.', 'dancer'),
    p('毒药对假面无效。', 'Poison does nothing to the Masked Wolf.', 'masker'),
    p('单独带刀的狼多刀的那一夜，会有两个人中刀，你只能救一个。', 'When a wolf who kills alone uses the extra kill, two players are hit and you can save only one.', ...MIMICS),
  ],
  hunter: [
    p('有梦魇时，每晚都会叫你睁眼，看自己有没有被恐惧。', 'With a Nightmare around, you wake every night to see whether you were blocked.', 'nightmare'),
    p('中刀、被放逐、被枪带走时，都可以开枪。', 'Works after a kill at night, an exile or a shot.'),
    p('殉情时不能开枪。', 'Cannot shoot when you die of the Wolf Beauty\'s charm.', 'wolfBeauty'),
    p('因为摄梦人出局时不能开枪。手机只说你被毒或被梦亡，不说是哪一个。', 'Cannot shoot when you leave because of the Dreamer. The phone says poison or a dream, but not which.', 'dreamer'),
    p('被侦探指定出局时不能开枪。', 'Cannot shoot when the Detective names you.', 'detective'),
    p('被恐惧的那一夜出局，不能开枪。', 'Cannot shoot if you die on a night you were blocked.', 'nightmare'),
    p('血月使徒自爆的那一夜出局，不能开枪。', 'Cannot shoot if you die on the night after the Blood Moon self-destructs.', 'bloodMoon'),
    p('你出局时游戏已经分出胜负，就不再开枪。', 'If the game is decided when you leave, there is no shot.'),
  ],
  idiot: [
    p('翻牌后还能发言，仍算在场的神职，但不能当警长。原来是警长，要交出警徽。', 'After that you may still talk and count as a living special, but cannot be sheriff. A sheriff has to give up the badge.'),
    p('只能挡放逐。中刀、被毒、被枪带走，一样会出局。', 'Only works against an exile. Kills, poison and shots still remove you.'),
    p('被侦探指定也会出局。', 'The Detective can still remove you.', 'detective'),
  ],
  guard: [
    p('可以守自己，也可以不守。', 'You may guard yourself, or nobody.'),
    p('只能挡狼刀，挡不住毒药。', 'Stops the wolves\' kill, not poison.', 'witch', 'merchant'),
    p('守的人又被女巫用解药救，还是会出局。', 'If the Witch also saves the player you guard, that player still dies.', 'witch'),
    p('挡不住魅惑带来的殉情。', 'Does not stop a death by the Wolf Beauty\'s charm.', 'wolfBeauty'),
    p('挡不住警犬撕咬。', 'Does not stop the Police Dog\'s bite.', 'dog'),
    p('挡不住共舞出局。', 'Does not save anyone from the dance.', 'dancer'),
  ],
  knight: [
    p('一局一次，只能在投票放逐前的发言时用。平票后再发言时不能用。', 'Once a game, only during the talk before the exile vote, not during the talk after a tie.'),
    p('对方是狼人，可以留遗言，然后天黑。对方是好人，大家继续发言。', 'If it was a wolf, they may leave last words, then night falls. If it was a good player, the talk goes on.'),
    p('灯影预言家是好人，决斗他你会出局。', 'The Shadow Seer is good, so that duel removes you.', 'lampSeer'),
    p('决斗到狼美人，被魅惑的人不会殉情。', 'If you duel the Wolf Beauty, the charmed player does not die.', 'wolfBeauty'),
  ],
  magician: [
    p('可以不换。例如换 3 号和 5 号，狼队刀 3 号，中刀的是 5 号。', 'You may skip it. Swap 3 and 5, and when the pack picks 3, seat 5 is hit.'),
    p('查验、毒药、守护、解药也一样，都会落到另一个人身上。', 'Checks, poison, guard and antidote land on the other player too.'),
    p('可以换自己。每个人一局只能被换一次。', 'You may swap yourself. Each player can be swapped only once a game.'),
  ],
  dreamer: [
    p('在狼人之前行动。不能选自己，时间到了没选，系统随机选。', 'You act before the wolves. Never yourself, and if time runs out, the pick is random.'),
    p('梦游的人不知道自己被选中。狼刀、毒药等夜里的伤害，当晚都伤不到他。', 'The sleepwalker is not told. Kills, poison and other harm at night do nothing to them that night.'),
    p('连续两晚选同一个人，他第二晚出局，解药和守护都救不了。隔一晚再选没事。', 'Pick the same player two nights in a row and they are out on the second. Neither antidote nor guard helps. With a night in between, nothing happens.'),
    p('你夜里出局，当晚梦游的人跟着出局。你白天出局，他没事。', 'If you leave at night, that night\'s sleepwalker leaves too. If you leave by day, they are fine.'),
    p('梦游的人中刀，女巫照样看到他被刀。', 'If the wolves attack the sleepwalker, the Witch still sees it.', 'witch'),
    p('觉醒隐狼或装甲狼学了摄梦，你们同一晚或先后两晚选到同一个人，他就出局，守护和解药都救不了。', 'If the Hidden Wolf or the Armor Wolf copied you and two of you pick the same player, in one night or on two nights in a row, that player is out. Neither guard nor antidote helps.', 'hiddenWolf', 'armorWolf'),
  ],
  mirror: [
    p('不能查自己。', 'You cannot check yourself.'),
    p('盗宝大师每晚换身份，你查到的是他当晚选的那张牌。', 'The Treasure Master changes every night, and you see the card picked that night.', 'treasureMaster'),
    p('觉醒隐狼或装甲狼模仿过别人以后，查到的是他模仿的身份，当晚刚模仿也一样。', 'Once the Hidden Wolf or the Armor Wolf has copied someone, you see the copied role, even on that same night.', 'hiddenWolf', 'armorWolf'),
  ],
  poisoner: [
    p('第一夜就可以用，也可以一直留着。', 'You may use it on night 1, or keep it.'),
    p('你不知道谁中刀。', 'You are not told whom the wolves attacked.'),
    p('毒药对正在梦游的人无效。', 'Poison does nothing to a sleepwalker.', 'dreamer'),
    p('毒药对猎魔人无效。', 'Poison does nothing to the Demon Hunter.', 'witcher'),
    p('毒药对舞者无效。', 'Poison does nothing to the Dancer.', 'dancer'),
    p('毒药对假面无效。', 'Poison does nothing to the Masked Wolf.', 'masker'),
  ],
  maskedMan: [
    p('中刀、被毒、因为梦游出局都一样。你自己不会知道受伤，天亮也不公布你，没有别人出局就是平安夜。', 'It works for a kill, a poison and a dream alike. You are not told that you were hurt, and neither is the table: with nobody else out, it is a quiet night.'),
    p('大家发完言，投票之前你才翻牌出局，有遗言，不能投票。', 'After the talk and before the vote, your card is turned over and you leave. You have last words, but no vote.'),
    p('警长竞选时有狼人自爆，你和昨夜出局的人一起公布，不翻牌。', 'If a wolf self-destructs during the sheriff election, you are announced with the others who left at night, and your card stays hidden.'),
    p('发言时有狼人自爆，你在天黑前翻牌出局。', 'If a wolf self-destructs during the talk, your card is turned over and you leave before nightfall.'),
    p('你负伤还没出局，最后一狼就自爆或出局了，好人赢。', 'If the last wolf leaves while you are hurt but still in, the good side wins.'),
    p('白天被放逐、被枪带走，马上出局，不翻牌。同一晚出局的猎人或狼王也可以带走你。', 'An exile or a shot by day removes you at once, and your card stays hidden. A Hunter or Wolf King who left the same night can shoot you too.'),
  ],
  gravekeeper: [
    p('昨天没有人被放逐，就没有结果，当晚不叫守墓人。', 'If nobody was exiled, there is nothing to learn and you are not called.'),
    p('只看投票放逐的人。自爆、开枪、决斗出局的都不算。', 'Only the exile vote counts, not a self-destruct, shot or duel.'),
    p('被转化的人算狼人。', 'A turned player counts as a wolf.', 'awakenedGargoyle'),
  ],
  witcher: [
    p('可以不用，也可以每晚都用。结果天亮才公布。', 'You may skip it, or use it every night. The result is announced at daybreak.'),
    p('守护和解药都挡不住狩猎。', 'Neither guard nor antidote stops the hunt.'),
  ],
  detective: [
    p('一局一次，只能在投票放逐前的发言时翻牌。有警长时，要等他选完发言顺序；你拿到警徽后，不再重选。警徽已经没了，也能拿到。', 'Once a game, during the talk before the exile vote. If there is a sheriff, wait until they have picked the speaking order, which then stays. You get the badge even if it was destroyed.'),
    p('翻牌后，当天狼人不能自爆，也不再投票放逐。', 'After you reveal, wolves cannot self-destruct and there is no exile vote that day.'),
    p('被指定的人会翻牌出局，有遗言，但不能开枪或带人。', 'Whoever you name has to reveal and is out, with last words, but cannot shoot or take anyone along.'),
    p('怪盗狼王顶盾时被指定，只翻牌，不出局。', 'A shielded Phantom Wolf reveals but stays.', 'phantomKing'),
    p('违规离场后不能再发言和投票，但你的身份还算活着，警徽也留着。', 'After the foul you can no longer talk or vote, but your role still counts as alive and keeps the badge.'),
  ],
  dog: [
    p('查验看到的是好人还是狼人。', 'The check shows good or wolf.'),
    p('守护和解药都挡不住撕咬。', 'Neither guard nor antidote stops the bite.'),
    p('只有当晚能用。侦探没有翻牌，或者指定的人没有出局，你就没有技能，当晚不叫警犬。', 'That night only. If the Detective never reveals, or the named player stays, you have no skill and are not called.'),
  ],
  dancer: [
    p('每晚必须选满三人，可以选自己。没选就随机。每个人一局只能跳一次，剩下不到三人就不能再跳。', 'You have to pick three each night, and may pick yourself. No pick means random. Each player dances only once a game, and with fewer than three left there is no dance.'),
    p('三个人都是同一阵营，就没有人因为跳舞出局。', 'If all three are on the same side, nobody leaves because of the dance.'),
    p('守护和解药都救不了因为跳舞出局的人。', 'Neither guard nor antidote saves whoever leaves because of the dance.'),
    p('你自己在舞池时，三个人当晚都不怕狼刀。', 'While you are dancing, the wolves\' kill cannot hurt any of the three.'),
    p('戴面具的人算相反的阵营。', 'Whoever wears the mask counts for the other side.', 'masker'),
  ],
  merchant: [
    p('必须送给别人，时间到了没送，系统随机送。', 'You have to give it to someone else. If time runs out, it is random.'),
    p('幸运儿当晚就能用，也可以留到以后，一共一次。每晚都会叫幸运儿，不管技能用没用掉、人还在不在。', 'The Lucky One can use it that night or later, once in all. The Lucky One is called every night, whether or not the skill is used or the player is still in.'),
    p('狼人收到，得不到技能。你天亮出局，守护和解药都救不了。', 'A wolf who gets it receives no skill. You leave at daybreak, and neither guard nor antidote helps.'),
    p('送出的守护和女巫的解药用在同一个人身上，他还是会出局。', 'If the gift guard and the Witch\'s antidote land on the same player, that player still dies.', 'witch'),
  ],
  lampSeer: [
    p('你的身份也随机显示为「预言家 1」或「预言家 2」，自己不知道是灯影预言家。', 'Your role also shows as Seer 1 or Seer 2, at random, so you do not know that you are the Shadow Seer.'),
    p('查好人显示狼人，查狼人显示好人。', 'Good players show as wolves, and wolves show as good.'),
    p('算平民。真预言家查你是好人。', 'Counts as a villager. The real Seer sees you as good.'),
  ],
  lonelyGirl: [
    p('榜样不知道自己被选中了。你也不知道他的身份。', 'The idol is not told, and you do not learn the idol\'s role.'),
    p('不管跟谁，都算平民，预言家查到的是好人。', 'Whoever the idol is, you count as a villager and the Seer sees you as good.'),
  ],
  // Their short text says it all.
  villager: [],
  scapegoat: [],
  copycat: [],
  lurkingWolf: [],
};

/** Roles that come from holding two certain cards. */
const combos: { name: Text; text: Text; notOn?: (board: Board) => boolean }[] = [
  { name: { zh: '金宝宝', en: 'Golden Baby' }, text: { zh: '两张牌都是平民。第一夜睁眼，互相认识，之后不用再睁眼。', en: 'Both cards are Villager. Golden Babies wake on the first night only and see each other.' } },
  {
    name: { zh: '金刚狼', en: 'Steel Wolf' },
    // The cards are dealt again when somebody gets two wolves.
    notOn: (board) => board.players === 6,
    text: {
      zh: '两张都是狼人牌，狼王和隐狼也算。一局一次「完杀」：狼队当晚这一刀打掉对方两张牌，守护和解药都挡不住，不会另外多一刀。自己掉过牌就不能用。',
      en: 'Both are wolf cards, and the Wolf King and the Lurking Wolf count. Once a game the pack\'s kill that night takes both cards of the victim, and neither guard nor antidote helps. There is no second kill. Not after losing a card yourself.',
    },
  },
];

export const combosOn = (board: Board) => combos.filter((x) => !x.notOn?.(board));

/** The lines about a role that matter on this board. `mimicGives` says what a wolf who mimics learns from each role. */
export function pointsOf(role: string, board: Board, lang: Lang, mimicGives: Record<string, string>): string[] {
  const lines = (rolePoints[role] ?? []).filter((x) => !(board.guess && x.usual) && (!x.with || x.with.some((r) => board.roles[r]))).map((x) => wordsOn(x[lang], board.id));
  if (!MIMICS.includes(role)) return lines;
  const learns = Object.keys(board.roles).filter((r) => mimicGives[r]);
  const nothing = lang === 'zh' ? '模仿其他身份，学不到技能。' : 'Any other role teaches you nothing.';
  return [...lines, ...learns.map((r) => (lang === 'zh' ? `模仿${nameOn(r, board.id, lang)}：${mimicGives[r]}` : `Mimic the ${nameOn(r, board.id, lang)}: ${mimicGives[r]}`)), nothing];
}
