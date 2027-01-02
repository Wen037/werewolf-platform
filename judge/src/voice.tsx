import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { wordsOn, type Lang } from '../shared/boards.ts';
import type { ClientMessage, GameView, PublicEvent, Stage } from '../shared/protocol.ts';
import { COUNTED_BY_DAY, DAWN_COUNTDOWN, steps } from '../shared/steps.ts';
import { dayTexts, type DayStage } from './day-text.ts';
import { Tick } from './feedback.tsx';
import { useLang } from './i18n.tsx';
import { TRACKS, useMusic, type Music } from './music.ts';
import { hush, prepare, speak, unlockSound } from './speaker.ts';
import { Sheet } from './ui.tsx';

type Texts = ReturnType<typeof useLang>['t'];

/** What the judge says in this stage. The big screen shows the same words. */
export function lineFor(stage: Stage, t: Texts, lang: Lang, board: string): string {
  if (stage.kind === 'cards') return stage.guess ? t.say.next : t.say.cards;
  if (stage.kind === 'manual') return '';
  if (stage.kind !== 'night') return dayTexts[lang].say(stage);
  if (stage.part === 'fall') return t.say.fall;
  if (stage.part === 'dawn') return t.say.dawn;
  const name = wordsOn(steps[stage.step]!.name[lang], board);
  if (stage.step === 'luckyNotice') return stage.part === 'act' ? t.say.notice : t.say.noticeClose;
  if (stage.part === 'wake') return t.say.guess(name);
  if (stage.part === 'act' && stage.guess) return t.say.act(name);
  return stage.part === 'act' ? t.say.open(name) : t.say.close(name);
}

/** Every line of the night, whichever roles are in the game. */
export const nightLines = (t: Texts, lang: Lang, board: string): string[] => [
  ...Object.keys(steps).flatMap((step) => (steps[step]!.wakeOnly ? ['close' as const] : ['act', 'close'] as const).map((part) => lineFor({ kind: 'night', night: 1, part, step }, t, lang, board))),
  lineFor({ kind: 'night', night: 1, part: 'fall' }, t, lang, board),
  lineFor({ kind: 'night', night: 1, part: 'dawn' }, t, lang, board),
  ...t.say.count,
];

/** What the judge is about to say by day, so far as it can be known: these lines are said right after a talk or a vote. */
function dayLines(players: number, lang: Lang): string[] {
  const day = 1;
  const round = 1;
  const news = (...events: PublicEvent[]): DayStage => ({ kind: 'news', day, dawn: false, events });
  const seats = Array.from({ length: players }, (_, i) => i + 1);
  const stages: DayStage[] = [
    { kind: 'signup', day, dawn: true },
    { kind: 'lastCall', day, candidates: [], withdrawn: [] },
    { kind: 'exileVote', day, round, candidates: [], voters: [] },
    { kind: 'exit', day, badge: null, keeps: false, asks: true },
    { kind: 'news', day, dawn: true, events: [{ type: 'nightDeaths', seats: [] }, { type: 'noLastWords' }] },
    ...seats.flatMap((seat): DayStage[] => [
      { kind: 'direction', day, sheriff: seat, first: { clockwise: seat, counter: seat } },
      { kind: 'lastWords', day, seats: [seat] },
      { kind: 'exit', day, badge: null, keeps: false, asks: true, named: seat },
      news({ type: 'nightDeaths', seats: [seat] }),
      news({ type: 'exileVote', round, votes: {}, rows: [{ target: seat, voters: [seat, seat, seat], score: 1 }] }, { type: 'exiled', seat }),
    ]),
  ];
  return stages.map((s) => dayTexts[lang].say(s));
}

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
export function useVoice(code: string, board: string, game: GameView | null | undefined, live: boolean, clockGap: number, muted: number, send: (m: ClientMessage) => void): Voice {
  const { t, lang } = useLang();
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(80);
  const [hidden, setHidden] = useState(document.hidden);
  /** Turned on by a tap that the server has not heard of yet. */
  const tapped = useRef(false);
  const [lost, setLost] = useState(() => localStorage.getItem(KEY) === code);
  const stage = game?.stage;
  const music = useMusic(on && stage?.kind === 'night');
  // While the night waits for the voice there is nothing to say; the line is said again once it goes on.
  const waiting = stage?.kind === 'night' && game?.endsAt === null;
  const key = stage && stage.kind !== 'manual' && !waiting ? JSON.stringify([game?.at, stage.kind === 'night' && game?.endsAt, stage.kind === 'campaign' && stage.withdrawn.length]) : '';
  const spoken = useRef('');

  // A locked phone or a page in the background may not speak, so it does not count as the voice.
  useEffect(() => {
    const look = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  useEffect(() => {
    if (!live) return;
    const sounds = on && !hidden;
    send({ type: 'sound', on: sounds, take: sounds && tapped.current });
    tapped.current = false;
  }, [live, on, hidden, send]);

  useEffect(() => {
    if (on && board) void prepare(nightLines(t, lang, board), lang);
  }, [on, t, lang, board]);
  const players = game?.seats.length ?? 0;
  useEffect(() => {
    if (on && players) void prepare(dayLines(players, lang), lang);
  }, [on, players, lang]);

  // By day the news is over, or the seconds start, as soon as the judge has said it.
  const at = stage && stage.kind !== 'cards' && stage.kind !== 'night' && stage.kind !== 'manual' ? game!.at : null;
  const told = useCallback(() => { if (at !== null) send({ type: 'said', at }); }, [at, send]);

  useEffect(() => {
    if (spoken.current === key) return;
    spoken.current = key;
    if (on && key && stage) speak(lineFor(stage, t, lang, board), lang, volume, told);
  }, [key, on, stage, t, lang, board, volume, told]);

  // Counts down the last seconds of a step and of the night, one number at a time so that it keeps to the clock.
  const counted = stage && (stage.kind === 'night' ? ['wake', 'act', 'dawn'].includes(stage.part) : COUNTED_BY_DAY.includes(stage.kind));
  const dawn = stage?.kind === 'night' && stage.part === 'dawn';
  const endsAt = counted ? (game?.endsAt ?? null) : null;
  useEffect(() => {
    if (!on || endsAt === null) return;
    const end = endsAt - clockGap - Date.now();
    const words = dawn ? t.say.count.slice(-DAWN_COUNTDOWN) : t.say.count;
    const timers = words.flatMap((word, i) => {
      const wait = end - (words.length - i) * 1000;
      return wait > 0 ? [window.setTimeout(() => speak(word, lang, volume), wait)] : [];
    });
    return () => timers.forEach(window.clearTimeout);
  }, [on, endsAt, dawn, clockGap, t, lang, volume]);

  const turnOn = () => {
    unlockSound();
    if (!on) tapped.current = true;
    setOn(true);
    music.prepare();
    setLost(false);
    localStorage.setItem(KEY, code);
    speak(stage ? lineFor(stage, t, lang, board) : t.voiceSample, lang, volume, told);
  };
  const turnOff = useCallback(() => {
    hush();
    setOn(false);
    setLost(false);
    localStorage.removeItem(KEY);
  }, []);
  useEffect(() => {
    if (muted) turnOff();
  }, [muted, turnOff]);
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

/** "Voice: on", with what is on in green. */
export function VoiceIsOn() {
  const [label, on] = useLang().t.voiceOn;
  return <span>{label}<span className="text-[#4fd08f]">{on}<Tick /></span></span>;
}

export function VoiceSheet({ voice, onClose }: { voice: Voice; onClose: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{t.voice}</h2>
      <p className="text-sm text-muted">{t.voiceSub}</p>
      <p role="status" className="font-bold">{voice.on ? <VoiceIsOn /> : t.voiceIsOff}</p>
      <button type="button" onClick={voice.toggle} className={`btn ${voice.on ? 'btn-line' : 'btn-gold'}`}>{voice.on ? t.voiceTurnOff : t.voiceOff}</button>
      <VolumeSlider label={t.volume} volume={voice.volume} setVolume={voice.setVolume} />
      {voice.on && <button type="button" onClick={voice.turnOn} className="btn btn-line">{t.voiceTest}</button>}
      <MusicSettings music={voice.music} />
      <p className="text-sm text-muted">{t.voiceMute}</p>
      <button type="button" onClick={onClose} className="btn btn-line">{t.close}</button>
    </Sheet>
  );
}

/** Turning the music on, picking another or changing its volume plays a short piece of it. */
function MusicSettings({ music }: { music: Music }) {
  const { t } = useLang();
  const { setTrying } = music;
  useEffect(() => () => setTrying(false), [setTrying]);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-bold">{t.music}</legend>
      <p className="text-sm text-muted">{t.musicSub}</p>
      <button type="button" onClick={() => { music.setOn(!music.on); setTrying(!music.on); }} className={`btn ${music.on ? 'btn-green' : 'btn-line'}`}>{music.on ? <>{t.musicOn}<Tick /></> : t.musicOff}</button>
      {music.on && (
        <>
          <VolumeSlider label={t.musicVolume} volume={music.volume} setVolume={(v) => { music.setVolume(v); setTrying(true); }} />
          <div role="group" aria-label={t.musicWhich} className="grid grid-cols-2 gap-2">
            {TRACKS.map((x) => <TrackButton key={x} on={music.track === x} onClick={() => music.setTrack(x)}>{t.musicTracks[x]}</TrackButton>)}
            {music.name && <TrackButton wide on={music.track === 'own'} onClick={() => music.setTrack('own')}>{music.name}</TrackButton>}
          </div>
          {/* Tapping the picker is also the tap that allows sound. */}
          <label className="btn btn-line flex cursor-pointer items-center justify-center focus-within:outline-3">
            {music.busy ? t.musicLoading : music.name ? t.musicOther : t.musicPick}
            <input type="file" accept="audio/*,.mp3,.m4a,.wav,.weba" disabled={music.busy} className="sr-only" onClick={unlockSound} onChange={(e) => { const file = e.target.files?.[0]; if (file) music.choose(file); e.target.value = ''; }} />
          </label>
          {music.failed && <p role="alert" className="font-bold text-wolf">{t.musicFailed}</p>}
        </>
      )}
    </fieldset>
  );
}

function TrackButton({ on, wide, onClick, children }: { on: boolean; wide?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-12 rounded-lg border-[1.5px] px-2 py-1 font-bold break-all ${on ? 'border-gold text-gold' : 'border-white/30'} ${wide ? 'col-span-2' : ''}`}>{children}{on && <Tick />}</button>;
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
