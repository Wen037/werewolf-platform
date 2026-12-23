import type { ReactNode } from 'react';
import { Fireflies } from './Fireflies.tsx';
import { Lightning } from './Lightning.tsx';
import { useSway } from './useSway.ts';

/** The castle at night. The sky, the mist and anything with the `sway` class move by different amounts. */
export function Castle({ className, children }: { className: string; children: ReactNode }) {
  const ref = useSway<HTMLDivElement>();
  return (
    <div ref={ref} className={`relative isolate overflow-hidden contain-paint bg-[#081a33] text-white ${className}`}>
      <div aria-hidden className="castle sway [--depth:2.5vw]" />
      <Lightning />
      <div aria-hidden className="sway absolute inset-0 -z-10 [--depth:5vw]">
        <img src="/art/mist.webp" alt="" className="mist" />
      </div>
      <Fireflies behind />
      {children}
    </div>
  );
}
