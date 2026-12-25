import type { Lang } from '../../shared/boards.ts';

/**
 * Lines that are written but not recorded yet. Until then the device's own voice reads them.
 * The test lets only these lines go without a recording, and fails if one stays here after it is recorded.
 */
export const pendingLines: Record<Lang, string[]> = {
  zh: [
    '身份已经发好了。你看到的是下家的身份，请在自己的手机上按住看，看完点记住了。',
    '觉得自己是狼人的，请睁眼。',
    '觉得自己是预言家的，请睁眼。',
    '觉得自己是女巫的，请睁眼。',
    '觉得自己是猎人的，请睁眼。',
    '觉得自己是守卫的，请睁眼。',
    '觉得自己是魔术师的，请睁眼。',
    '觉得自己是魔镜少女的，请睁眼。',
    '第一轮发言，随便说。',
    '第二轮发言。',
    '每人必须告诉下家一个身份，真假都可以。',
  ],
  en: [
    'The roles are dealt. You see the role of the next player. Hold the card on your own phone, then tap Got it.',
    'Werewolves: if you think this is you, open your eyes.',
    'Seer: if you think this is you, open your eyes.',
    'Witch: if you think this is you, open your eyes.',
    'Hunter: if you think this is you, open your eyes.',
    'Guard: if you think this is you, open your eyes.',
    'Magician: if you think this is you, open your eyes.',
    'Mirror Girl: if you think this is you, open your eyes.',
    'First talk. Say what you like.',
    'Second talk. Everyone has to tell the next player a role, true or false.',
  ],
};
