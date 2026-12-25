import { createContext, useContext } from 'react';
import { useLang } from './i18n.tsx';
import type { Music } from './music.ts';

/** The night music of this device, or null when it is not the voice and so plays none. */
export const NightMusic = createContext<Music | null>(null);

/** Turns while the music is on. A tap turns the music off or on, like the button in the voice settings. */
export function MusicNote({ big }: { big?: boolean }) {
  const { t } = useLang();
  const music = useContext(NightMusic);
  if (!music) return null;
  const label = music.on ? t.musicOn : t.musicOff;
  return (
    <button type="button" aria-label={label} title={label} onClick={() => music.setOn(!music.on)} className={`flex size-11 flex-none items-center justify-center rounded-full ${music.on ? 'text-gold' : 'text-[#a89eca]'}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`${big ? 'size-8' : 'size-6'} ${music.on ? 'animate-[spin_4s_linear_infinite]' : ''}`}>
        <path d="M9 4l11-2v14.5a3.2 3.2 0 1 1-2-3V7L11 8.3v10.2a3.2 3.2 0 1 1-2-3z" fill="currentColor" />
        {!music.on && <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />}
      </svg>
    </button>
  );
}
