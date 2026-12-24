import { useMemo, useState } from 'react';
import { createAvatar } from '@dicebear/core';
import * as pixelArt from '@dicebear/pixel-art';
import { avatarUrl } from '../shared/avatar.ts';

/** The pixel faces of the old werewolf.sg, drawn in the browser. */
export const pixelFace = (seed: string) => createAvatar(pixelArt, { seed, backgroundColor: ['cfc6e6'] }).toDataUri();

/** `seed` is an avatar text, see shared/avatar.ts. One text always gives the same face. */
export function Avatar({ seed, label = '', className = '' }: { seed: string; label?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = broken === seed ? null : avatarUrl(seed);
  // A pixel face also stands in for a picture that does not load.
  const src = useMemo(() => url ?? pixelFace(seed), [seed, url]);
  return <img src={src} alt={label} onError={() => setBroken(seed)} className={`rounded-full bg-[#cfc6e6] object-cover ${className}`} />;
}
