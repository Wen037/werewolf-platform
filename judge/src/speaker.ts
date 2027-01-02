import type { Lang } from '../shared/boards.ts';
import { clipPath, clipsOf } from './voice-clips.ts';

/** After this the device's own voice reads the line instead. */
const SLOWEST_LOAD_MS = 3_000;
/** A phone that lost its sound may leave the request to start it again unanswered, until somebody taps. */
const SLOWEST_RESUME_MS = 800;

let context: AudioContext | undefined;
let volumeKnob: GainNode | undefined;
let playing: AudioBufferSourceNode[] = [];
/** Counts the lines, so that a line whose recording loads too late does not talk over the next one. */
let latest = 0;
let talking = false;
/** What the device reads out. Chrome never tells the end of a line that nothing holds on to. */
const reading = new Set<SpeechSynthesisUtterance>();
const listeners = new Set<(talking: boolean) => void>();
/** Recordings the server does not have. Asking again would only delay the device's own voice. */
const missing = new Set<string>();
const loaded = new Map<string, Promise<AudioBuffer>>();

/** Tells when the judge starts and stops talking, for example to turn music down. Returns how to stop listening. */
export function onTalking(listener: (talking: boolean) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function setTalking(now: boolean) {
  if (now === talking) return;
  talking = now;
  listeners.forEach((tell) => tell(now));
}

/** The one place all sound comes from. Null until the first tap that turned the voice on. */
export const audioContext = (): AudioContext | null => context ?? null;

/** Phones only allow sound that starts with a tap, so call this in the tap itself. */
export function unlockSound() {
  if (!('AudioContext' in window)) return;
  // Without this an iPhone on silent plays nothing.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';
  if (!context) {
    context = new AudioContext();
    volumeKnob = context.createGain();
    volumeKnob.connect(context.destination);
    // A call, another app or a locked screen stops the sound, and some phones only let a tap start it again. Any tap will do.
    for (const tap of ['pointerup', 'click']) document.addEventListener(tap, wakeSound, true);
  }
  void context.resume();
}

function wakeSound() {
  if (context && context.state !== 'running') void context.resume().catch(() => undefined);
}

/** Starts the sound again if it was stopped. Fails soon when the phone does not allow it, so that the line is not lost. */
async function soundBack(sound: AudioContext) {
  if (sound.state === 'running') return;
  await Promise.race([sound.resume(), new Promise((_, fail) => { window.setTimeout(() => fail(new Error('The sound stays off')), SLOWEST_RESUME_MS); })]);
}

async function load(path: string): Promise<AudioBuffer> {
  if (missing.has(path)) throw new Error(`No recording at ${path}`);
  let clip = loaded.get(path);
  if (!clip) {
    clip = fetch(path, { signal: AbortSignal.timeout(SLOWEST_LOAD_MS) })
      .then((r) => {
        // A missing file gets the web page instead.
        if (r.ok && !r.headers.get('content-type')?.startsWith('audio/')) missing.add(path);
        if (!r.ok || missing.has(path)) throw new Error(`No recording at ${path}`);
        return r.arrayBuffer();
      })
      .then((data) => context!.decodeAudioData(data));
    loaded.set(path, clip);
    clip.catch(() => loaded.delete(path));
  }
  return clip;
}

/** Gets recordings ready, so that the judge does not wait for the network. */
export async function prepare(lines: string[], lang: Lang) {
  if (!context) return;
  const paths = [...new Set(lines.flatMap(clipsOf))].map((clip) => clipPath(clip, lang));
  // One after the other, to leave the connection free for the game.
  for (const path of paths) await load(path).catch(() => {});
}

/** `done` is called once the whole line has been heard, and never if something else cut it short. */
export function speak(line: string, lang: Lang, volume: number, done?: () => void) {
  hush();
  // A tied vote is only shown, so there is nothing to wait for.
  if (!line) return done?.();
  void say(line, lang, volume, latest, done);
}

export function hush() {
  latest += 1;
  for (const source of playing) source.stop();
  playing = [];
  // Some browsers lose a line that starts right after a cancel, so only cancel what is there.
  const device = window.speechSynthesis;
  if (device?.speaking || device?.pending) device.cancel();
  setTalking(false);
}

const finish = (turn: number, done?: () => void) => {
  if (turn !== latest) return;
  reading.clear();
  setTalking(false);
  done?.();
};

async function say(line: string, lang: Lang, volume: number, turn: number, done?: () => void) {
  try {
    if (!context || !volumeKnob) throw new Error('Sound is not allowed yet');
    const clips = await Promise.all(clipsOf(line).map((clip) => load(clipPath(clip, lang))));
    // iPhones stop the sound after a call or a locked screen.
    await soundBack(context);
    if (turn !== latest) return;
    volumeKnob.gain.value = volume / 100;
    let at = context.currentTime + 0.02;
    for (const clip of clips) {
      const source = context.createBufferSource();
      source.buffer = clip;
      source.connect(volumeKnob);
      source.start(at);
      at += clip.duration;
      playing.push(source);
    }
    setTalking(true);
    playing.at(-1)!.onended = () => finish(turn, done);
  } catch {
    if (turn === latest) readAloud(line, lang, volume, turn, done);
  }
}

/** The device's own voice, for a line without a recording. */
function readAloud(line: string, lang: Lang, volume: number, turn: number, done?: () => void) {
  if (!('speechSynthesis' in window)) return;
  const words = new SpeechSynthesisUtterance(line);
  reading.clear();
  reading.add(words);
  words.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
  words.rate = 0.9;
  words.volume = volume / 100;
  words.onend = () => finish(turn, done);
  words.onerror = () => finish(turn);
  setTalking(true);
  window.speechSynthesis.speak(words);
}
