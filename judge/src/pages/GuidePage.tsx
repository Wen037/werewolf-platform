import { Link, useParams } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import { Guide } from '../BoardGuide.tsx';
import { useLang } from '../i18n.tsx';
import { reviewTexts } from '../review-text.ts';
import { Notice, PhoneFrame } from '../ui.tsx';

/** What a board is about, for anyone who has the link. */
export function GuidePage() {
  const board = findBoard(useParams().id);
  const { lang, t } = useLang();
  if (!board) return <Notice text={t.guideGone}><Link to="/" className="btn btn-gold">{t.home}</Link></Notice>;
  return (
    <PhoneFrame rose title={t.guide} sub={t.brand}>
      <title>{`${board.name[lang]} · ${t.guide} · ${t.brand}`}</title>
      <main className="flex flex-1 flex-col gap-4 px-5 pb-6">
        <div className="flex flex-col gap-4 frost p-5"><Guide board={board} /></div>
        <Link to="/" className="btn btn-gold flex items-center justify-center">{reviewTexts[lang].play}</Link>
      </main>
    </PhoneFrame>
  );
}
