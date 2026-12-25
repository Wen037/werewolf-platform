import type { Text } from '../shared/boards.ts';

/** What the author tells the players on the home pages: how to use the site, and what is new. */
interface Part { title: Text; lines: Text[] }

export const siteText = {
  zh: {
    guide: '怎么玩',
    guideSub: '作者 Wen 写给第一次来的你',
    news: '更新记录',
    newsNow: '这次更新了什么',
    report: '报告问题',
    by: '作者 Wen',
  },
  en: {
    guide: 'How to play',
    guideSub: 'From Wen, who made this, for your first game',
    news: 'Updates',
    newsNow: "What's new",
    report: 'Report a problem',
    by: 'Made by Wen',
  },
};

export const guide: Part[] = [
  {
    title: { zh: '开局前', en: 'Before the game' },
    lines: [
      { zh: '面对面坐一圈，每人一部手机。', en: 'Sit in a circle, one phone each.' },
      { zh: '房主开房、选板子，其他人扫码入座。', en: 'The host opens a room and picks a role set. Everyone else scans the code and takes a seat.' },
      { zh: '房主的手机放法官语音，摆在桌子中间，音量调大。', en: "The host's phone plays the judge. Put it in the middle and turn it up." },
    ],
  },
  {
    title: { zh: '夜里', en: 'At night' },
    lines: [
      { zh: '全程闭眼，叫到你的角色再睁眼，照手机提示做。', en: 'Keep your eyes closed until your role is called, then follow your phone.' },
      { zh: '看身份要按住屏幕，小心旁边的人看到。', en: 'Hold the screen to see your role, and mind who sits next to you.' },
    ],
  },
  {
    title: { zh: '白天', en: 'By day' },
    lines: [
      { zh: '轮流发言，说完由房主点「下一阶段」。投票在手机上点。', en: 'Take turns to talk. Then the host taps Next stage. You vote on your phone.' },
      { zh: '点错了，房主可以「退回上一步」，只能退到当天。', en: 'Tapped wrong? The host can go back a step, within the same day.' },
    ],
  },
  {
    title: { zh: '出状况时', en: 'If something goes wrong' },
    lines: [
      { zh: '断线或锁屏了，重新打开网页就回到座位。', en: 'If your phone locks or drops out, open the page again and you are back in your seat.' },
      { zh: '不清楚角色技能，点「角色介绍」。', en: 'Not sure what a role does? Tap Roles.' },
      { zh: '想先练习，一个人也能玩「测试模式」。', en: 'To practise alone, use test mode.' },
    ],
  },
];

export interface Release { version: string; date: string; lines: Text[] }

/** Newest first. Two or three short lines each. Players who have been here before see the first one once. */
export const releases: Release[] = [
  {
    version: '0.4',
    date: '2026-12-26',
    lines: [
      { zh: '主页加上「怎么玩」和更新记录', en: 'The home page has a guide and a list of updates' },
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
