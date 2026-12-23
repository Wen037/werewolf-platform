import type { CSSProperties } from 'react';

const COUNT = 20;
const NIGHT_COUNT = 7;

/** Fixed numbers instead of random ones, so every phone at the table shows exactly the same fireflies. */
const flies = Array.from({ length: COUNT }, (_, i) => {
  const mix = (k: number) => (((i + 1) * k) % 97) / 97;
  return {
    '--x': `${mix(37) * 100}vw`,
    '--y': `${10 + mix(59) * 80}vh`,
    '--dx': `${(mix(23) - 0.5) * 120}px`,
    '--dy': `${(mix(71) - 0.5) * 110}px`,
    '--size': `${3 + mix(41) * 4}px`,
    '--time': `${5 + mix(13) * 5}s`,
    '--wait': `${mix(83) * -10}s`,
  } as CSSProperties;
});

/** `dim` is for the night: few and faint, so no face lights up. It never depends on whose turn it is. */
export function Fireflies({ dim = false, behind = false }: { dim?: boolean; behind?: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none fixed inset-0 overflow-hidden ${behind ? '-z-10' : 'z-10'} ${dim ? 'opacity-40' : ''}`}>
      {flies.slice(0, dim ? NIGHT_COUNT : COUNT).map((style, i) => <i key={i} className="firefly" style={style} />)}
    </div>
  );
}
