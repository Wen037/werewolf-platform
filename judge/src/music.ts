import { useEffect, useState } from 'react';
import { audioContext, onTalking, unlockSound } from './speaker.ts';

/** Seconds in one round of each track. The files run a second longer at both ends, so the loop has no gap. */
const rounds = { rain: 64, forest: 64, castle: 80, campfire: 80 };
export type Track = keyof typeof rounds;
export const tracks = Object.keys(rounds) as Track[];
const LOOP_START = 0.5;

/** The music never stops for the voice, it only steps back, so that it still covers small noises. */
const DUCKED = 0.5;
/** Full volume here is still quieter than the judge. */
const LOUDEST = 0.8;

let knobs: { level: GainNode; duck: GainNode } | null = null;
interface Playing { track: Track; source?: AudioBufferSourceNode; fade: GainNode }
let playing: Playing | null = null;
const files = new Map<Track, Promise<AudioBuffer>>();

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

// A phone call or a locked screen stops the sound; it may go on once the page is back.
document.addEventListener('visibilitychange', () => {
  const ctx = audioContext();
  if (!document.hidden && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
});

let release = 0;
onTalking((talking) => {
  const mix = mixer();
  if (!mix) return;
  window.clearTimeout(release);
  if (talking) mix.duck.gain.setTargetAtTime(DUCKED, mix.ctx.currentTime, 0.08);
  // Waits a little, so that the music does not jump up between the numbers of the countdown.
  else release = window.setTimeout(() => mix.duck.gain.setTargetAtTime(1, mix.ctx.currentTime, 0.4), 700);
});

function load(track: Track, ctx: AudioContext): Promise<AudioBuffer> {
  let file = files.get(track);
  if (!file) {
    file = fetch(`/music/${track}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`music ${r.status}`))))
      .then((data) => ctx.decodeAudioData(data));
    files.set(track, file);
    // Try again the next time it is needed.
    file.catch(() => files.delete(track));
  }
  return file;
}

function play(track: Track | null) {
  if (playing?.track === track) return;
  const mix = mixer();
  if (!mix) return;
  const { ctx, level } = mix;
  if (playing) {
    const { source, fade } = playing;
    playing = null;
    fade.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    source?.stop(ctx.currentTime + 3);
  }
  if (!track) return;
  const fade = ctx.createGain();
  fade.gain.value = 0;
  fade.connect(level);
  const mine: Playing = { track, fade };
  playing = mine;
  load(track, ctx).then(
    (buffer) => {
      if (playing !== mine) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_START;
      source.loopEnd = LOOP_START + rounds[track];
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
  track: Track | null;
  setTrack: (track: Track | null) => void;
  volume: number;
  setVolume: (v: number) => void;
  /** Loads the track ahead of the night. Call it after a tap has allowed sound. */
  prepare: () => void;
  /** Plays outside the night, to choose a track. */
  setTrying: (on: boolean) => void;
}

const KEY = 'music';

function saved(): { track: Track | null; volume: number } {
  try {
    const { track, volume } = JSON.parse(localStorage.getItem(KEY)!) as { track: Track | null; volume: number };
    if ((track === null || tracks.includes(track)) && volume >= 10 && volume <= 100) return { track, volume };
  } catch { /* nothing saved, or not readable */ }
  return { track: 'rain', volume: 50 };
}

/** The music of the night, on the device that is the voice. */
export function useMusic(night: boolean): Music {
  const [choice, setChoice] = useState(saved);
  const [trying, setTrying] = useState(false);
  const { track, volume } = choice;
  const now = night || trying ? track : null;

  useEffect(() => {
    if (now || playing) play(now);
  }, [now]);
  useEffect(() => () => play(null), []);
  useEffect(() => {
    const mix = now && mixer();
    if (mix) mix.level.gain.setTargetAtTime((volume / 100) * LOUDEST, mix.ctx.currentTime, 0.05);
  }, [now, volume]);

  const prepare = (wanted = track) => {
    const ctx = audioContext();
    if (ctx && wanted) void load(wanted, ctx).catch(() => undefined);
  };
  const change = (next: typeof choice) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setChoice(next);
    unlockSound();
    prepare(next.track);
  };
  return {
    track,
    volume,
    setTrack: (t) => change({ track: t, volume }),
    setVolume: (v) => change({ track, volume: v }),
    prepare: () => prepare(),
    setTrying,
  };
}
