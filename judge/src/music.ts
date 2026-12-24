import { useCallback, useEffect, useState } from 'react';
import { keepFile, makeLoop, MAX_BYTES, readFile, type Loop } from './music-file.ts';
import { audioContext, onTalking, unlockSound } from './speaker.ts';

/** The music never stops for the voice, it only steps back, so that it still covers small noises. */
const DUCKED = 0.5;
/** The site's own music, in /music. The first one plays until the host picks another. Licences are in README.md. */
export const TRACKS = ['vampire', 'tension', 'forest', 'carol'] as const;
/** One of the site's, or the host's own file. */
export type Track = (typeof TRACKS)[number] | 'own';
/** Full volume here is still quieter than the judge. */
const LOUDEST = 0.8;
/** Long enough to hear how loud it is. */
const SAMPLE_MS = 10_000;

let knobs: { level: GainNode; duck: GainNode } | null = null;
interface Playing { track: Track; source?: AudioBufferSourceNode; fade: GainNode }
let playing: Playing | null = null;
let loaded: { track: Track; loop: Promise<Loop> } | null = null;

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

async function read(track: Track): Promise<ArrayBuffer> {
  const file = track === 'own' && (await readFile().catch(() => undefined));
  if (file) return file.data;
  // The browser may have cleared the host's file. The night must not be silent then.
  const answer = await fetch(`/music/${track === 'own' ? TRACKS[0] : track}.mp3`);
  if (!answer.ok) throw new Error(`No music: ${answer.status}`);
  return answer.arrayBuffer();
}

function load(ctx: AudioContext, track: Track): Promise<Loop> {
  if (loaded?.track !== track) {
    const mine = { track, loop: read(track).then(async (data) => makeLoop(await ctx.decodeAudioData(data))) };
    loaded = mine;
    // Try again the next time it is needed.
    mine.loop.catch(() => { if (loaded === mine) loaded = null; });
  }
  return loaded.loop;
}

function stop() {
  const ctx = audioContext();
  if (!playing || !ctx) return;
  const { source, fade } = playing;
  playing = null;
  fade.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
  source?.stop(ctx.currentTime + 3);
}

function start(track: Track) {
  const mix = mixer();
  if (!mix || playing?.track === track) return;
  stop();
  const { ctx, level } = mix;
  const fade = ctx.createGain();
  fade.gain.value = 0;
  fade.connect(level);
  const mine: Playing = { track, fade };
  playing = mine;
  load(ctx, track).then(
    (music) => {
      if (playing !== mine) return;
      const source = ctx.createBufferSource();
      source.buffer = music.buffer;
      source.loop = true;
      source.loopStart = music.start;
      source.loopEnd = music.end;
      source.connect(fade);
      source.start(0, music.start);
      mine.source = source;
      fade.gain.setTargetAtTime(music.gain, ctx.currentTime, 0.5);
    },
    () => {
      if (playing === mine) playing = null;
    },
  );
}

export interface Music {
  track: Track;
  /** Plays a short piece of it too. */
  setTrack: (track: Track) => void;
  /** The name of the host's own file on this device, if there is one. */
  name: string | null;
  /** The last file that was picked cannot be played here. */
  failed: boolean;
  busy: boolean;
  choose: (file: File) => void;
  on: boolean;
  setOn: (on: boolean) => void;
  volume: number;
  setVolume: (v: number) => void;
  /** Loads the music ahead of the night. Call it after a tap has allowed sound. */
  prepare: () => void;
  /** Plays a short piece outside the night, or ends it. Asking again while it plays makes it last longer. */
  setTrying: (on: boolean) => void;
}

const KEY = 'music';

/** No track means that none was ever chosen. */
interface Choice { on: boolean; volume: number; track?: Track }

function saved(): Choice {
  try {
    const { on, volume, track } = JSON.parse(localStorage.getItem(KEY)!) as Choice;
    const known = track === 'own' || TRACKS.some((x) => x === track);
    if (typeof on === 'boolean' && volume >= 10 && volume <= 100) return { on, volume, track: known ? track : undefined };
  } catch { /* nothing saved, or not readable */ }
  return { on: true, volume: 50 };
}

/** The music of the night, on the device that is the voice. */
export function useMusic(night: boolean): Music {
  const [choice, setChoice] = useState(saved);
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const [triedAt, setTriedAt] = useState(0);
  const setTrying = useCallback((next: boolean) => setTriedAt(next ? Date.now() : 0), []);
  const { on, volume } = choice;
  // Before there was a list, having a file was the choice.
  const track = choice.track ?? (name ? 'own' : TRACKS[0]);
  const now = on && (night || triedAt > 0);

  useEffect(() => {
    readFile().then((file) => setName((picked) => picked ?? file?.name ?? null), () => undefined);
  }, []);
  // A new file has a new name, or was stopped when it was picked.
  useEffect(() => {
    if (now) start(track);
    else stop();
  }, [now, track, name, state]);
  useEffect(() => stop, []);
  useEffect(() => {
    if (!triedAt) return;
    const end = window.setTimeout(() => setTriedAt(0), SAMPLE_MS);
    return () => window.clearTimeout(end);
  }, [triedAt]);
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

  const prepare = (next = track) => {
    const ctx = audioContext();
    if (ctx) void load(ctx, next).catch(() => undefined);
  };
  const change = (part: Partial<Choice>) => {
    const next = { ...choice, ...part };
    localStorage.setItem(KEY, JSON.stringify(next));
    setChoice(next);
    unlockSound();
    prepare(next.track);
  };
  const choose = async (file: File) => {
    setState('busy');
    try {
      unlockSound();
      if (file.size > MAX_BYTES) throw new Error('Too big');
      const music = makeLoop(await audioContext()!.decodeAudioData(await file.arrayBuffer()));
      stop();
      loaded = { track: 'own', loop: Promise.resolve(music) };
      // Without room to keep it, the music still plays until the page is closed.
      await keepFile({ name: file.name, data: await file.arrayBuffer() }).catch(() => undefined);
      setName(file.name);
      change({ track: 'own' });
      setTrying(true);
      setState('ready');
    } catch {
      setState('failed');
    }
  };
  return {
    track,
    setTrack: (next) => { change({ track: next }); setTrying(true); setState('ready'); },
    name,
    failed: state === 'failed',
    busy: state === 'busy',
    choose: (file) => void choose(file),
    on,
    volume,
    setOn: (next) => change({ on: next }),
    setVolume: (v) => change({ volume: v }),
    prepare: () => prepare(),
    setTrying,
  };
}
