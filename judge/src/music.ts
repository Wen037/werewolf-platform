import { useCallback, useEffect, useState } from 'react';
import { dropFile, keepFile, makeLoop, MAX_BYTES, readFile, type Loop } from './music-file.ts';
import { audioContext, onTalking, unlockSound } from './speaker.ts';

/** The music never stops for the voice, it only steps back, so that it still covers small noises. */
const DUCKED = 0.5;
/** The site's own music, used until the host picks a file. Its licence is in README.md. */
const OWN = '/music/night.mp3';
/** Full volume here is still quieter than the judge. */
const LOUDEST = 0.8;
/** Long enough to hear how loud it is. */
const SAMPLE_MS = 10_000;

let knobs: { level: GainNode; duck: GainNode } | null = null;
interface Playing { source?: AudioBufferSourceNode; fade: GainNode }
let playing: Playing | null = null;
let loop: Promise<Loop> | null = null;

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

/** The host's file if there is one, or else the site's music. */
async function read(): Promise<ArrayBuffer> {
  const file = await readFile().catch(() => undefined);
  if (file) return file.data;
  const answer = await fetch(OWN);
  if (!answer.ok) throw new Error(`No music: ${answer.status}`);
  return answer.arrayBuffer();
}

function load(ctx: AudioContext): Promise<Loop> {
  if (!loop) {
    const mine = read().then(async (data) => makeLoop(await ctx.decodeAudioData(data)));
    loop = mine;
    // Try again the next time it is needed.
    mine.catch(() => { if (loop === mine) loop = null; });
  }
  return loop;
}

function stop() {
  const ctx = audioContext();
  if (!playing || !ctx) return;
  const { source, fade } = playing;
  playing = null;
  fade.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
  source?.stop(ctx.currentTime + 3);
}

function start() {
  const mix = mixer();
  if (playing || !mix) return;
  const { ctx, level } = mix;
  const fade = ctx.createGain();
  fade.gain.value = 0;
  fade.connect(level);
  const mine: Playing = { fade };
  playing = mine;
  load(ctx).then(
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
  /** The name of the file chosen on this device, or null for the site's music. */
  name: string | null;
  /** The last file that was picked cannot be played here. */
  failed: boolean;
  busy: boolean;
  choose: (file: File) => void;
  remove: () => void;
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
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const [triedAt, setTriedAt] = useState(0);
  const setTrying = useCallback((next: boolean) => setTriedAt(next ? Date.now() : 0), []);
  const { on, volume } = choice;
  const now = on && (night || triedAt > 0);

  useEffect(() => {
    readFile().then((file) => setName((picked) => picked ?? file?.name ?? null), () => undefined);
  }, []);
  // A new file has a new name, or was stopped when it was picked.
  useEffect(() => {
    if (now) start();
    else stop();
  }, [now, name, state]);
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

  const prepare = () => {
    const ctx = audioContext();
    if (ctx) void load(ctx).catch(() => undefined);
  };
  const change = (next: typeof choice) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setChoice(next);
    unlockSound();
    prepare();
  };
  const choose = async (file: File) => {
    setState('busy');
    try {
      unlockSound();
      if (file.size > MAX_BYTES) throw new Error('Too big');
      const music = makeLoop(await audioContext()!.decodeAudioData(await file.arrayBuffer()));
      stop();
      loop = Promise.resolve(music);
      // Without room to keep it, the music still plays until the page is closed.
      await keepFile({ name: file.name, data: await file.arrayBuffer() }).catch(() => undefined);
      setName(file.name);
      change({ on: true, volume });
      setTrying(true);
      setState('ready');
    } catch {
      setState('failed');
    }
  };
  const remove = () => {
    stop();
    loop = null;
    setTrying(false);
    setState('ready');
    void dropFile().catch(() => undefined).then(() => setName(null));
  };
  return {
    name,
    failed: state === 'failed',
    busy: state === 'busy',
    choose: (file) => void choose(file),
    remove,
    on,
    volume,
    setOn: (next) => change({ on: next, volume }),
    setVolume: (v) => change({ on, volume: v }),
    prepare,
    setTrying,
  };
}
