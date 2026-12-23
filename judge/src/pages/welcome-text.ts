import type { Text } from '../../shared/boards.ts';

export const howItWorks: { title: Text; text: Text }[] = [
  { title: { zh: "1. 开房入座", en: "1. Take your seats" }, text: { zh: "房主选板子，朋友扫码进来，按真实座位点自己的号。", en: "The host picks a role set. Friends scan in and tap their real seat." } },
  { title: { zh: "2. 按住看身份", en: "2. Hold to see your role" }, text: { zh: "手指按住牌面才显示，松手马上盖回去。", en: "The card shows only while you hold it." } },
  { title: { zh: "3. 听法官念流程", en: "3. Listen to the judge" }, text: { zh: "房主的手机出声。所有人的夜间画面一个样，旁人看不出谁在动。", en: "The host's phone speaks. Night screens look alike, so nobody can tell who is acting." } },
  { title: { zh: "4. 投票和复盘", en: "4. Vote and review" }, text: { zh: "票数同时揭晓。打完能看每晚的刀和药，再去留言板接着吵。", en: "Votes are revealed together. Afterwards, see every kill and potion, then argue on the board." } },
];

export const sides: { title: Text; text: Text; wolf: boolean; art: string[] }[] = [
  { title: { zh: "狼人阵营", en: "Werewolves" }, text: { zh: "平民全部出局，或者神职全部出局，狼人赢。", en: "Win when every villager is out, or every special role is out." }, wolf: true, art: ['wolfking', 'beauty', 'wolf-pack'] },
  { title: { zh: "好人阵营", en: "Good side" }, text: { zh: "狼人全部出局，好人赢。", en: "Win when every werewolf is out." }, wolf: false, art: ['witch', 'seer', 'idiot'] },
];

export const rules: { title: Text; items: Text[] }[] = [
  {
    title: { zh: "夜里", en: "At night" },
    items: [
      { zh: "见过面的狼人可以在手机上打字商量，只在夜里开放。觉醒隐狼、石像鬼和假面不和狼队见面，进不了频道。狼人出局后，看不到也不能发言。", en: "Wolves who know each other can type to the pack, at night only. The Hidden Wolf, Gargoyle and Masked Wolf never meet the pack, so they stay out. Once a wolf is out, the chat closes to them." },
      { zh: "刀数最多的人被刀，一样多就随机。", en: "The player with the most knives is attacked. Ties are random." },
      { zh: "女巫每晚最多用一瓶药，能不能救自己由板子决定。解药用掉后，看不到今晚谁被刀。", en: "The Witch uses one potion a night. The role set decides if she can save herself. Once the antidote is gone, she no longer sees the target." },
      { zh: "预言家每晚查一人，只知道是好人还是狼人。", en: "The Seer checks one player a night: good or werewolf." },
    ],
  },
  {
    title: { zh: "白天", en: "By day" },
    items: [
      { zh: "第一天先竞选警长。警长放逐时算 1.5 票。", en: "Day 1 starts with a sheriff election. The sheriff's exile vote counts 1.5." },
      { zh: "发言在桌上进行，网页不计时。", en: "Talk happens at the table. The site keeps no time." },
      { zh: "票数同时揭晓。平票的人不能投，其他人再投一次，再平就没人出局。", en: "Votes are revealed together. On a tie, everyone but the tied players votes again. Tie again and nobody leaves." },
      { zh: "狼人可以自爆，马上天黑。", en: "A werewolf may self-destruct, and night falls at once." },
    ],
  },
  {
    title: { zh: "出局的时候", en: "When someone is out" },
    items: [
      { zh: "猎人被刀或被放逐能开枪，被毒不能。", en: "The Hunter shoots if attacked or exiled, but not if poisoned." },
      { zh: "白痴被放逐时翻牌，留在场上，不能再投票。他是警长就要处理警徽。", en: "An exiled Idiot reveals and stays, without a vote. If sheriff, the badge moves on." },
      { zh: "狼美人出局，被魅惑的人殉情。被骑士决斗，或者当晚空连，就不会。", en: "When the Wolf Beauty leaves, the charmed player dies too, unless a Knight's duel did it or she charmed nobody that night." },
      { zh: "警长出局时，移交或撕掉警徽。", en: "A sheriff who is out passes the badge or tears it up." },
      { zh: "同一晚又被守护又被解药救，算奶死。", en: "Guarded and saved on the same night still means death." },
      { zh: "出局的人头像变灰，写上怎么出局：放逐、自爆、决斗、殉情。夜里出局只写「夜间」，不说是刀还是毒。", en: "A player who is out turns grey, with the reason: exiled, self-destruct, duel or love. A night death only says Night, never knife or poison." },
    ],
  },
];
