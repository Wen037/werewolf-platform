import type { VoteNote } from '../shared/protocol.ts';
import { dayTexts } from './day-text.ts';
import { useLang } from './i18n.tsx';
import { grouped } from './review-text.ts';

/** Who voted for whom. */
export function VoteList({ votes }: { votes: VoteNote['votes'] }) {
  const { lang } = useLang();
  return <>{grouped(votes).map(([target, by]) => <span key={target} className="block">{dayTexts[lang].voteLine(target, by)}</span>)}</>;
}
