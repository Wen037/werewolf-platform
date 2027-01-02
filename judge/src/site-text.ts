import type { Text } from '../shared/boards.ts';

/** What the site tells the players on the home pages: how to use the site, and what is new. */
interface Part { title: Text; lines: Text[] }

export const siteText = {
  zh: {
    guide: '怎么玩',
    news: '更新记录',
    report: '报告问题',
  },
  en: {
    guide: 'How to play',
    news: 'Updates',
    report: 'Report a problem',
  },
};

export const guide: Part[] = [
  {
    title: { zh: '开局前', en: 'Before the game' },
    lines: [
      { zh: '面对面坐一圈，每人一部手机。', en: 'Sit in a circle, one phone each.' },
      { zh: '房主开房、选板子，其他人点击链接或扫码入座。', en: 'The host opens a room and picks a role set. Everyone else opens the link or scans the code, and takes a seat.' },
      { zh: '房主的手机放法官语音，摆在桌子中间，音量调大。', en: "The host's phone plays the judge. Put it in the middle and turn it up." },
    ],
  },
  {
    title: { zh: '夜里', en: 'At night' },
    lines: [
      { zh: '全程闭眼，叫到你的角色再睁眼，照手机提示做。', en: 'Keep your eyes closed until your role is called, then follow your phone.' },
      { zh: '操作完把手机收起来，别让人看到。', en: 'When you are done, put your phone away, so that nobody sees it.' },
    ],
  },
  {
    title: { zh: '白天', en: 'By day' },
    lines: [
      { zh: '白天的手机界面平时不显示身份，可以放心使用。只有按住看身份、点开「技能」时，别让人看到。', en: 'By day your phone does not normally show your role, so you can use it freely. Just keep it to yourself while you hold for your role or open Skill.' },
      { zh: '轮流发言，说完由房主点「下一阶段」。投票在手机上点。', en: 'Take turns to talk. Then the host taps Next stage. You vote on your phone.' },
      { zh: '点错了，房主点上方的「退回上一步」，只能退到当天。', en: 'Tapped wrong? The host can go back a step at the top, within the same day.' },
    ],
  },
  {
    title: { zh: '出状况时', en: 'If something goes wrong' },
    lines: [
      { zh: '断线或锁屏了，重新打开网页就回到座位。', en: 'If your phone locks or drops out, open the page again and you are back in your seat.' },
      { zh: '想改由真人法官主持，房主在白天点「接管」，打完再补全复盘。', en: 'Want a person to run the rest? The host taps Take over by day, and completes the review afterwards.' },
      { zh: '不清楚角色技能，点「角色介绍」。', en: 'Not sure what a role does? Tap Roles.' },
      { zh: '想先练习，一个人也能玩「测试模式」。', en: 'To practise alone, use test mode.' },
    ],
  },
];

interface Release { version: string; date: string; lines: Text[] }

/** Newest first. Two or three short lines each. */
export const releases: Release[] = [
  {
    version: '0.9.0',
    date: '2027-01-02',
    lines: [
      { zh: '白天房主可以点「接管」，改由真人法官在桌上主持，身份继续保密', en: 'By day the host can tap Take over, and a person runs the rest at the table. Roles stay secret' },
      { zh: '打完后全部身份一起公开，房主可以在 24 小时内补全复盘，补的部分标着「房主补录」', en: 'When it ends, all roles are shown at once, and the host has 24 hours to complete the review. What they add is marked' },
    ],
  },
  {
    version: '0.8.4',
    date: '2027-01-02',
    lines: [
      { zh: '蒙面人夜里受伤，发完言后会翻牌出局；发言时有狼人自爆，就在天黑前翻牌出局', en: 'A Masked Man who was hurt at night now turns the card over when leaving, after the talk or before nightfall if a wolf self-destructs' },
      { zh: '警长竞选时有狼人自爆，受伤的蒙面人和昨夜出局的人一起公布，不翻牌', en: 'If a wolf self-destructs during the sheriff election, a hurt Masked Man is announced with the others who left at night' },
    ],
  },
  {
    version: '0.8.3',
    date: '2027-01-01',
    lines: [
      { zh: '盗宝大师再次选摄梦人时，会看到上次摄的是谁。再选同一个人，他就梦亡。', en: 'When the Treasure Master picks the Dreamer again, they see their previous target. Picking that player again removes them.' },
    ],
  },
  {
    version: '0.8.2',
    date: '2026-12-30',
    lines: [
      { zh: '机械狼、觉醒隐狼和装甲狼的额外狼刀，改在自己行动时用，不会再消失', en: 'The Mech Wolf, Hidden Wolf and Armor Wolf use their extra kill on their own turn, and no longer lose it' },
    ],
  },
  {
    version: '0.8.1',
    date: '2026-12-30',
    lines: [
      { zh: '盗宝大师：通灵师可以重复查同一个人了', en: 'Treasure Master: the Psychic may check the same player again' },
    ],
  },
  {
    version: '0.8',
    date: '2026-12-30',
    lines: [
      { zh: '新板子：盗宝大师，12 人。盗宝大师每晚从三张底牌里换一个身份，还有通灵师、毒师和蒙面人。毒师和蒙面人也能放进自定义板子', en: 'New role set for 12: the Treasure Master takes another role every night, with the Psychic, the Poisoner and the Masked Man. The last two fit your own sets too' },
      { zh: '不和狼队见面的狼，第二夜起每晚都看得到自己带刀了没有', en: 'Wolves who do not meet the pack see every night, from night 2, whether they hold the knife' },
      { zh: '夜里叫人的顺序重新排过：守卫和摄梦人最先，查验在女巫之后，乌鸦靠后', en: 'The night has a new order: the Guard and the Dreamer come early, checks follow the Witch, and the Crow comes near the end' },
      { zh: '谍影重重：睁错眼的人，当晚照样可以被刀、被查验、被用技能', en: 'Shadow Spies: whoever woke as the wrong role can still be killed, checked or picked that night' },
    ],
  },
  {
    version: '0.7',
    date: '2026-12-30',
    lines: [
      { zh: '新板子：15 人机械装甲狼，机械狼和装甲狼各能模仿一个人的技能，装甲狼也能放进自定义板子', en: 'New role set for 15: the Mech Wolf and the Armor Wolf each copy one player\'s skill. Your own sets can have the Armor Wolf too' },
    ],
  },
  {
    version: '0.6',
    date: '2026-12-27',
    lines: [
      { zh: '登录后点自己的头像，可以看最近 30 天的对局，点一局就打开复盘', en: 'Signed in? Tap your picture to see your games of the last 30 days, and tap a game for its review' },
      { zh: '新手引导一直开着，不会自己关；不想看可以在等人页关掉', en: 'Tips stay on until you turn them off while waiting for players' },
    ],
  },
  {
    version: '0.5',
    date: '2026-12-26',
    lines: [
      { zh: '金宝宝加了 6 人局和狼王，连续 3 个平安夜好人赢', en: 'Golden Baby for 6 players and with the Wolf King, and good wins after 3 quiet nights in a row' },
      { zh: '夜里轮到你时，手机会提醒你倒数到 1 就闭眼', en: 'On your turn at night, your phone tells you to close your eyes when the count reaches 1' },
      { zh: '自定义板子里，白狼王等特殊狼人可以选几个', en: 'Your own sets can have several of the same special wolf, such as the White Wolf King' },
      { zh: '自定义板子的每种玩法各记住你上次配的板子，换玩法不会丢', en: 'Each way to play keeps the set you last put together for it' },
      { zh: '自定义板子加了熊，谍影重重也能放各种狼人', en: 'The Bear for your own sets, and more kinds of wolves in Shadow Spies' },
      { zh: '能点的才亮；房主白天在上面就能「退回上一步」', en: 'Only what you can tap is bright, and the host finds Go back at the top of the page by day' },
      { zh: '板子介绍可以分享给别人', en: 'Share what a role set is about' },
      { zh: '新手引导写明开局的每一步：打开声音、房间设置、分享、开始', en: 'Tips number the steps to start a game: voice, settings, share, start' },
    ],
  },
  {
    version: '0.4',
    date: '2026-12-26',
    lines: [
      { zh: '自定义板子多了十五个新角色', en: 'Fifteen new roles for your own sets' },
      { zh: '主页有「怎么玩」，每一步都有新手提示，夜里选人的步骤都有「确定」', en: 'A guide on the home page, a tip at every step, and a Confirm button for every choice at night' },
      { zh: '法官说得更短，掉线后更快连回来，手机更省电', en: 'The judge says less, phones reconnect faster and use less power' },
    ],
  },
  {
    version: '0.3',
    date: '2026-12-25',
    lines: [
      { zh: '新板子：谍影重重、狼王摄梦人，自定义板子也多了两种玩法', en: 'New role sets: Shadow Spies, Wolf King and Dreamer. Your own sets have two more ways to play' },
      { zh: '差一个人可以加机器人，白天点错了可以退回上一步', en: 'Add a robot when one player is missing, and go back a step by day' },
      { zh: '新手引导：该点的地方会闪光', en: 'Newcomers see a glow where to tap next' },
    ],
  },
  {
    version: '0.2',
    date: '2026-12-24',
    lines: [
      { zh: '每副板子都有说明，写清楚每个角色的技能', en: 'Every role set has a guide to its roles' },
      { zh: '夜里有背景音乐，白天有公共记录和发言计时', en: 'Music at night, a public record and a talk timer by day' },
      { zh: '复盘可以存成文字或网页', en: 'Save a review as text or as a web page' },
    ],
  },
  {
    version: '0.1',
    date: '2026-12-23',
    lines: [
      { zh: '第一版：发牌、法官语音、投票、复盘和留言板', en: 'First version: dealing, the voice of the judge, votes, reviews and the message board' },
    ],
  },
];
