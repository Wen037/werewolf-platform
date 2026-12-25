import { useState } from 'react';
import { avatarUrl, randomFaceUrl } from '../shared/avatar.ts';

/** `seed` is an avatar text, see shared/avatar.ts. One text always gives the same face. */
export function Avatar({ seed, label = '', className = '' }: { seed: string; label?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  // A random face also stands in for a picture that does not load.
  const src = (broken === seed ? null : avatarUrl(seed)) ?? randomFaceUrl(seed);
  return <img src={src} alt={label} onError={() => setBroken(seed)} className={`rounded-full bg-[#2a2150] object-cover ${className}`} />;
}
