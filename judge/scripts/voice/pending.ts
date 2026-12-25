import type { Lang } from '../../shared/boards.ts';

/**
 * Lines that are written but not recorded yet. Until then the device's own voice reads them.
 * The test lets only these lines go without a recording, and fails if one stays here after it is recorded.
 */
export const pendingLines: Record<Lang, string[]> = {
  zh: [],
  en: [],
};
