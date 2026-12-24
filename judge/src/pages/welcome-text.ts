import type { Text } from '../../shared/boards.ts';

export const howItWorks: { title: Text; text: Text }[] = [
  { title: { zh: "1. 开房入座", en: "1. Take your seats" }, text: { zh: "房主选板子，邀请玩家进来。", en: "The host picks a role set and invites the players." } },
  { title: { zh: "2. 按住看身份", en: "2. Hold to see your role" }, text: { zh: "手指按住显示身份。", en: "Your role shows while your finger is down." } },
  { title: { zh: "3. 法官流程", en: "3. The judge leads" }, text: { zh: "房主的手机播放法官语音。", en: "The host’s phone plays the judge’s voice." } },
  { title: { zh: "4. 下一阶段", en: "4. Next stage" }, text: { zh: "发言完毕，房主手机点击下一阶段，电子法官继续主持。", en: "When the talk is over, the host taps “Next stage” and the judge carries on." } },
];
