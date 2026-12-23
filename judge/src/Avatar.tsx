import { useMemo } from 'react';
import { createAvatar } from '@dicebear/core';
import * as pixelArt from '@dicebear/pixel-art';

/** The same pixel faces as werewolf.sg, drawn in the browser. One text always gives the same face. */
export function Avatar({ seed, label = '', className = '' }: { seed: string; label?: string; className?: string }) {
  const src = useMemo(() => createAvatar(pixelArt, { seed, backgroundColor: ['cfc6e6'] }).toDataUri(), [seed]);
  return <img src={src} alt={label} className={`rounded-full ${className}`} />;
}
