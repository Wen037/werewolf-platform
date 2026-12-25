import type { Lang } from '../../shared/boards.ts';

/**
 * Lines that are written but not recorded yet. Until then the device's own voice reads them.
 * The test lets only these lines go without a recording, and fails if one stays here after it is recorded.
 */
export const pendingLines: Record<Lang, string[]> = {
  zh: [
    '身份已经发好了。你看到的是下家的身份，请在自己的手机上按住看，看完点记住了。',
    '觉得自己是狼人的，请睁眼。',
    '狼人请行动。',
    '觉得自己是预言家的，请睁眼。',
    '预言家请行动。',
    '觉得自己是女巫的，请睁眼。',
    '女巫请行动。',
    '觉得自己是猎人的，请睁眼。',
    '猎人请行动。',
    '觉得自己是守卫的，请睁眼。',
    '守卫请行动。',
    '觉得自己是魔术师的，请睁眼。',
    '魔术师请行动。',
    '觉得自己是魔镜少女的，请睁眼。',
    '魔镜少女请行动。',
  ],
  en: [
    'The roles are dealt. You see the role of the next player. Hold the card on your own phone, then tap Got it.',
    'Werewolves: if you think this is you, open your eyes.',
    'Werewolves, it is your turn to act.',
    'Seer: if you think this is you, open your eyes.',
    'Seer, it is your turn to act.',
    'Witch: if you think this is you, open your eyes.',
    'Witch, it is your turn to act.',
    'Hunter: if you think this is you, open your eyes.',
    'Hunter, it is your turn to act.',
    'Guard: if you think this is you, open your eyes.',
    'Guard, it is your turn to act.',
    'Magician: if you think this is you, open your eyes.',
    'Magician, it is your turn to act.',
    'Mirror Girl: if you think this is you, open your eyes.',
    'Mirror Girl, it is your turn to act.',
  ],
};
