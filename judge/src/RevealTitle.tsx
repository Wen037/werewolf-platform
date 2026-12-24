import { Fragment, useRef, useState, type PointerEvent } from 'react';
import { useLang } from './i18n.tsx';

const SHOWN_MS = 2_500;

/**
 * A title that turns red and into another lettering from the left up to the mouse, as on the old site.
 * A tap turns all of it for a moment, because a phone has no mouse.
 */
export function RevealTitle({ text, className = '' }: { text: string; className?: string }) {
  const { lang } = useLang();
  /** How much is turned, in percent of the width. */
  const [shown, setShown] = useState(0);
  const [following, setFollowing] = useState(false);
  const back = useRef(0);

  const follow = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    window.clearTimeout(back.current);
    setFollowing(true);
    setShown(Math.min(100, Math.max(0, ((e.clientX - left) / width) * 100)));
  };
  const leave = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    setFollowing(false);
    setShown(0);
  };
  const tap = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch') return;
    window.clearTimeout(back.current);
    setFollowing(false);
    setShown(100);
    back.current = window.setTimeout(() => setShown(0), SHOWN_MS);
  };

  const move = following ? '' : 'transition-all duration-500';
  // Each part keeps the place and width it has in the plain lettering, so that both lie on top of each other. Lines break between parts.
  const parts = lang === 'zh' ? text.split(/(?<=，)/) : text.split(' ');
  const gap = lang === 'zh' ? '' : ' ';
  return (
    <h1 onPointerMove={follow} onPointerLeave={leave} onPointerUp={tap} className={`relative w-fit cursor-default select-none ${className}`}>
      <span className={`block ${move}`} style={{ clipPath: `inset(-20% -5% -20% ${shown}%)` }}>{text}</span>
      <span aria-hidden className={`absolute inset-0 ${move}`} style={{ clipPath: `inset(-20% ${shown ? 100 - shown : 105}% -20% -5%)` }}>
        {parts.map((part, i) => (
          <Fragment key={i}>
            <span className="relative inline-block">
              <span className="invisible">{part}</span>
              <span className="reveal-letters absolute inset-x-[-20%] top-1/2 -translate-y-1/2 text-center whitespace-nowrap">{part}</span>
            </span>
            {gap}
          </Fragment>
        ))}
      </span>
      <span aria-hidden className={`pointer-events-none absolute -inset-y-3 w-1.5 bg-linear-to-b from-transparent via-[#2a0d12] to-transparent ${move}`} style={{ left: `${shown}%`, rotate: `${(shown - 40) * 0.1}deg`, opacity: shown > 0 && shown < 100 ? 1 : 0 }} />
    </h1>
  );
}
