import { useEffect, useState } from 'react';
import { audioContext, onTalking, unlockSound } from './speaker.ts';

const FILE = '/music/night.mp3';
/** Seconds in one round. The file runs a second longer at both ends, so the loop has no gap. */
const ROUND = 190.85;
const LOOP_START = 0.5;

/** The music never stops for the voice, it only steps back, so that it still covers small noises. */
const DUCKED = 0.5;
/** Full volume here is still quieter than the judge. */
const LOUDEST = 0.8;

let knobs: { level: GainNode; duck: GainNode } | null = null;
interface Playing { source?: AudioBufferSourceNode; fade: GainNode }
let playing: Playing | null = null;
let file: Promise<AudioBuffer> | null = null;

/** The music's own two knobs, once a tap has allowed sound. */
function mixer() {
  const ctx = audioContext();
  if (!ctx) return null;
  if (!knobs) {
    knobs = { level: ctx.createGain(), duck: ctx.createGain() };
    knobs.level.connect(knobs.duck).connect(ctx.destination);
  }
  return { ctx, ...knobs };
}

let release = 0;
onTalking((talking) => {
  const mix = mixer();
  if (!mix) return;
  window.clearTimeout(release);
  if (talking) mix.duck.gain.setTargetAtTime(DUCKED, mix.ctx.currentTime, 0.08);
  // Waits a little, so that the music does not jump up between the numbers of the countdown.
  else release = window.setTimeout(() => mix.duck.gain.setTargetAtTime(1, mix.ctx.currentTime, 0.4), 700);
});

function load(ctx: AudioContext): Promise<AudioBuffer> {
  if (!file) {
    file = fetch(FILE)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`music ${r.status}`))))
      .then((data) => ctx.decodeAudioData(data));
    // Try again the next time it is needed.
    file.catch(() => { file = null; });
  }
  return file;
}

function play(on: boolean) {
  if (!!playing === on) return;
  const mix = mixer();
  if (!mix) return;
  const { ctx, level } = mix;
  if (playing) {
    const { source, fade } = playing;
    playing = null;
    fade.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    source?.stop(ctx.currentTime + 3);
  }
  if (!on) return;
  const fade = ctx.createGain();
  fade.gain.value = 0;
  fade.connect(level);
  const mine: Playing = { fade };
  playing = mine;
  load(ctx).then(
    (buffer) => {
      if (playing !== mine) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_START;
      source.loopEnd = LOOP_START + ROUND;
      source.connect(fade);
      source.start(0, LOOP_START);
      mine.source = source;
      fade.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
    },
    () => {
      if (playing === mine) playing = null;
    },
  );
}

export interface Music {
  on: boolean;
  setOn: (on: boolean) => void;
  volume: number;
  setVolume: (v: number) => void;
  /** Loads the music ahead of the night. Call it after a tap has allowed sound. */
  prepare: () => void;
  /** Plays outside the night, to hear how loud it is. */
  setTrying: (on: boolean) => void;
}

const KEY = 'music';

function saved(): { on: boolean; volume: number } {
  try {
    const { on, volume } = JSON.parse(localStorage.getItem(KEY)!) as { on: boolean; volume: number };
    if (typeof on === 'boolean' && volume >= 10 && volume <= 100) return { on, volume };
  } catch { /* nothing saved, or not readable */ }
  return { on: true, volume: 50 };
}

/** The music of the night, on the device that is the voice. */
export function useMusic(night: boolean): Music {
  const [choice, setChoice] = useState(saved);
  const [trying, setTrying] = useState(false);
  const { on, volume } = choice;
  const now = on && (night || trying);

  useEffect(() => {
    play(now);
  }, [now]);
  useEffect(() => () => play(false), []);
  // A phone call or a locked screen stops the sound; it may go on once the page is back.
  useEffect(() => {
    const wake = () => {
      const ctx = audioContext();
      if (!document.hidden && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, []);
  useEffect(() => {
    const mix = now && mixer();
    if (mix) mix.level.gain.setTargetAtTime((volume / 100) * LOUDEST, mix.ctx.currentTime, 0.05);
  }, [now, volume]);

  const prepare = (wanted = on) => {
    const ctx = audioContext();
    if (ctx && wanted) void load(ctx).catch(() => undefined);
  };
  const change = (next: typeof choice) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setChoice(next);
    unlockSound();
    prepare(next.on);
  };
  return {
    on,
    volume,
    setOn: (next) => change({ on: next, volume }),
    setVolume: (v) => change({ on, volume: v }),
    prepare: () => prepare(),
    setTrying,
  };
}
