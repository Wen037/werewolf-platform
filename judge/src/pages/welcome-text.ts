import type { Text } from '../../shared/boards.ts';

export const howItWorks: { title: Text; text: Text }[] = [
  { title: { zh: "1. 开房入座", en: "1. Take your seats" }, text: { zh: "房主选板子，朋友扫码进来，按真实座位点自己的号。", en: "The host picks a role set. Friends scan in and tap their real seat." } },
  { title: { zh: "2. 按住看身份", en: "2. Hold to see your role" }, text: { zh: "手指按住牌面才显示，松手马上盖回去。", en: "The card shows only while you hold it." } },
  { title: { zh: "3. 听法官念流程", en: "3. Listen to the judge" }, text: { zh: "房主的手机出声。所有人的夜间画面一个样，旁人看不出谁在动。", en: "The host's phone speaks. Night screens look alike, so nobody can tell who is acting." } },
  { title: { zh: "4. 投票和复盘", en: "4. Vote and review" }, text: { zh: "票数同时揭晓。打完能看每晚的刀和药，再去留言板接着吵。", en: "Votes are revealed together. Afterwards, see every kill and potion, then argue on the board." } },
];
