import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../shared/boards.ts';
import type { ClientMessage, GameView, Stage } from '../shared/protocol.ts';
import { COUNTDOWN, COUNTED_BY_DAY, steps } from '../shared/steps.ts';
import { dayTexts } from './day-text.ts';
import { Tick } from './feedback.tsx';
import { useLang } from './i18n.tsx';
import { tracks, useMusic, type Music } from './music.ts';
import { hush, prepare, speak, unlockSound } from './speaker.ts';
import { Sheet } from './ui.tsx';

type Texts = ReturnType<typeof useLang>['t'];

/** What the judge says in this stage. The big screen shows the same words. */
export function lineFor(stage: Stage, t: Texts, lang: Lang): string {
  if (stage.kind === 'cards') return t.say.cards;
  if (stage.kind !== 'night') return dayTexts[lang].say(stage);
  if (stage.part === 'fall') return t.say.fall;
  const step = steps[stage.step]!;
  if (stage.step === 'luckyNotice') return stage.part === 'act' ? t.say.notice : t.say.noticeClose;
  return stage.part === 'act' ? t.say.open(step.name[lang]) : t.say.close(step.name[lang]);
}

/** Every line of the night, whichever roles are in the game. */
export const nightLines = (t: Texts, lang: Lang): string[] => [
  ...Object.keys(steps).flatMap((step) => (['act', 'close'] as const).map((part) => lineFor({ kind: 'night', night: 1, part, step }, t, lang))),
  lineFor({ kind: 'night', night: 1, part: 'fall' }, t, lang),
  ...t.say.count,
];

/** The room where this device was the voice. */
const KEY = 'voice';

export interface Voice {
  on: boolean;
  volume: number;
  setVolume: (v: number) => void;
  toggle: () => void;
  turnOn: () => void;
  turnOff: () => void;
  /** The voice was on here before the page was opened again. Phones need a new tap to allow sound. */
  lost: boolean;
  music: Music;
}

/** Reads each stage aloud once. Phones only allow sound after a tap, so it always starts off. */
export function useVoice(code: string, game: GameView | null | undefined, live: boolean, clockGap: number, send: (m: ClientMessage) => void): Voice {
  const { t, lang } = useLang();
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(80);
  const [hidden, setHidden] = useState(document.hidden);
  const [lost, setLost] = useState(() => localStorage.getItem(KEY) === code);
  const stage = game?.stage;
  const music = useMusic(on && stage?.kind === 'night');
  // While the night waits for the voice there is nothing to say; the line is said again once it goes on.
  const waiting = stage?.kind === 'night' && game?.endsAt === null;
  const key = stage && !waiting ? JSON.stringify([game?.at, game?.endsAt, stage.kind === 'campaign' && stage.withdrawn.length]) : '';
  const spoken = useRef('');

  // A locked phone or a page in the background may not speak, so it does not count as the voice.
  useEffect(() => {
    const look = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  useEffect(() => {
    if (live) send({ type: 'sound', on: on && !hidden });
  }, [live, on, hidden, send]);

  useEffect(() => {
    if (on) void prepare(nightLines(t, lang), lang);
  }, [on, t, lang]);

  useEffect(() => {
    if (spoken.current === key) return;
    spoken.current = key;
    if (on && key && stage) speak(lineFor(stage, t, lang), lang, volume);
  }, [key, on, stage, t, lang, volume]);

  // Counts down the last seconds of a step, one number at a time so that it keeps to the clock.
  const counted = stage && (stage.kind === 'night' ? stage.part === 'act' : COUNTED_BY_DAY.includes(stage.kind));
  const endsAt = counted ? (game?.endsAt ?? null) : null;
  useEffect(() => {
    if (!on || endsAt === null) return;
    const end = endsAt - clockGap - Date.now();
    const timers = t.say.count.flatMap((word, i) => {
      const wait = end - (COUNTDOWN - i) * 1000;
      return wait > 0 ? [window.setTimeout(() => speak(word, lang, volume), wait)] : [];
    });
    return () => timers.forEach(window.clearTimeout);
  }, [on, endsAt, clockGap, t, lang, volume]);

  const turnOn = () => {
    unlockSound();
    setOn(true);
    music.prepare();
    setLost(false);
    localStorage.setItem(KEY, code);
    speak(stage ? lineFor(stage, t, lang) : t.voiceSample, lang, volume);
  };
  const turnOff = () => {
    hush();
    setOn(false);
    setLost(false);
    localStorage.removeItem(KEY);
  };
  return { on, volume, setVolume, turnOn, turnOff, lost, music, toggle: on ? turnOff : turnOn };
}

export function RestoreVoice({ voice }: { voice: Voice }) {
  const { t } = useLang();
  return (
    <Sheet onClose={voice.turnOff}>
      <h2 className="text-xl">{t.voiceLost}</h2>
      <button type="button" onClick={voice.turnOn} className="btn btn-gold">{t.voiceRestore}</button>
    </Sheet>
  );
}

export function VoiceSheet({ voice, onClose }: { voice: Voice; onClose: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{t.voice}</h2>
      <p className="text-sm text-muted">{t.voiceSub}</p>
      <p role="status" className="font-bold">{voice.on ? <>{t.voiceOn}<Tick /></> : t.voiceIsOff}</p>
      <button type="button" onClick={voice.toggle} className={`btn ${voice.on ? 'btn-line' : 'btn-gold'}`}>{voice.on ? t.voiceTurnOff : t.voiceOff}</button>
      <VolumeSlider label={t.volume} volume={voice.volume} setVolume={voice.setVolume} />
      {voice.on && <button type="button" onClick={voice.turnOn} className="btn btn-line">{t.voiceTest}</button>}
      <MusicPicker music={voice.music} />
      <p className="text-sm text-muted">{t.voiceMute}</p>
      <button type="button" onClick={onClose} className="btn bg-rule text-ink">{t.close}</button>
    </Sheet>
  );
}

/** Picking a track plays it until the sheet closes, so "Test the voice" is heard over it. */
function MusicPicker({ music }: { music: Music }) {
  const { t } = useLang();
  const { setTrying } = music;
  useEffect(() => () => setTrying(false), [setTrying]);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-bold">{t.music}</legend>
      <p className="text-sm text-muted">{t.musicSub}</p>
      <div className="grid grid-cols-2 gap-2">
        {[...tracks, null].map((track) => (
          <button key={track ?? 'none'} type="button" aria-pressed={music.track === track} onClick={() => { music.setTrack(track); setTrying(true); }} className={`btn text-[15px] ${track ? '' : 'col-span-2'} ${music.track === track ? 'btn-gold' : 'btn-line'}`}>
            {track ? t.musicTracks[track] : t.musicNone}
          </button>
        ))}
      </div>
      {music.track && <VolumeSlider label={t.musicVolume} volume={music.volume} setVolume={music.setVolume} />}
    </fieldset>
  );
}

function VolumeSlider({ label, volume, setVolume }: { label: string; volume: number; setVolume: (v: number) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 font-bold">
      {label}
      <input type="range" min={10} max={100} step={10} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-wolf" />
      <span className="w-12 text-right tabular-nums">{volume}%</span>
    </label>
  );
}
