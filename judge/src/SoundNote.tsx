import { useState, type ReactNode } from 'react';
import { useLang } from './i18n.tsx';
import { Confirm } from './ui.tsx';
import type { Voice } from './voice.tsx';

/**
 * The music note of the game, on every device that may be the judge's voice.
 * Gray: this device is silent, and a tap makes it the voice. Blue: it is the voice, and a tap turns the music off or on.
 * The voice itself is not turned off here, because the night stops without it.
 * The question is separate, because the note is drawn again in every step of the night.
 */
export function useSoundNote(voice: Voice, { elsewhere, exposed, big }: {
  /** Another device is the voice now. */
  elsewhere: boolean;
  /** A sound from this device would tell the others who is holding it with open eyes. */
  exposed: boolean;
  big?: boolean;
}): { note: ReactNode; question: ReactNode } {
  const { t } = useLang();
  const [asking, setAsking] = useState(false);
  const { on, music } = voice;
  const turnOn = () => {
    if (!music.on) music.setOn(true);
    voice.turnOn();
  };
  const tap = () => {
    if (on) music.setOn(!music.on);
    else if (elsewhere || exposed) setAsking(true);
    else turnOn();
  };
  const label = !on ? t.soundHereOff : music.on ? t.musicOn : t.musicOff;
  return {
    note: (
      <button type="button" aria-label={label} title={label} onClick={tap} className={`flex size-11 flex-none items-center justify-center rounded-full max-[379px]:-mx-1.5 ${on ? 'text-[#6fa8e8]' : 'text-[#7d7896]'}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`${big ? 'size-8' : 'size-6'} ${on && music.on ? 'turns animate-[spin_4s_linear_infinite]' : ''}`}>
          <path d="M9 4l11-2v14.5a3.2 3.2 0 1 1-2-3V7L11 8.3v10.2a3.2 3.2 0 1 1-2-3z" fill="currentColor" />
          {on && !music.on && <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />}
        </svg>
      </button>
    ),
    question: asking && !on && (
      <Confirm title={t.soundHere} text={[exposed && t.soundExposes, elsewhere && t.soundMoves].filter(Boolean).join('')} yes={t.soundHereYes} onYes={() => { turnOn(); setAsking(false); }} onNo={() => setAsking(false)} />
    ),
  };
}
