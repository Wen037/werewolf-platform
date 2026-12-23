import type { ErrorCode } from '../../shared/protocol.ts';
import { useLang } from '../i18n.tsx';
import { ErrorText } from '../ui.tsx';

export function StatusLine({ live, busy, error }: { live: boolean; busy: boolean; error: ErrorCode | null }) {
  const { t } = useLang();
  if (live) return <ErrorText error={error} />;
  return <p role="status" className="min-h-6 text-center text-[15px]">{busy ? t.resending : t.reconnecting}</p>;
}
