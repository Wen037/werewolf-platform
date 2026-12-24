import type { Lang } from '../../shared/boards.ts';

/**
 * Lines that are written but not recorded yet. Until then the device's own voice reads them.
 * The test lets only these lines go without a recording, and fails if one stays here after it is recorded.
 */
export const pendingLines: Record<Lang, string[]> = {
  zh: ['请所有玩家整理表情。'],
  en: ['Everyone, compose your faces.'],
};
