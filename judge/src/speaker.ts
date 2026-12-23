import type { Lang } from '../shared/boards.ts';
import { clipPath, clipsOf } from './voice-clips.ts';

/** After this the device's own voice reads the line instead. */
const SLOWEST_LOAD_MS = 3_000;

let context: AudioContext | undefined;
let volumeKnob: GainNode | undefined;
let playing: AudioBufferSourceNode[] = [];
/** Counts the lines, so that a line whose recording loads too late does not talk over the next one. */
let latest = 0;
let talking = false;
const listeners = new Set<(talking: boolean) => void>();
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
  }
  void context.resume();
}

function load(path: string): Promise<AudioBuffer> {
  let clip = loaded.get(path);
  if (!clip) {
    clip = fetch(path, { signal: AbortSignal.timeout(SLOWEST_LOAD_MS) })
      .then((r) => {
        // A missing file gets the web page instead.
        if (!r.ok || !r.headers.get('content-type')?.startsWith('audio/')) throw new Error(`No recording at ${path}`);
        return r.arrayBuffer();
      })
      .then((data) => context!.decodeAudioData(data));
    loaded.set(path, clip);
    clip.catch(() => loaded.delete(path));
  }
  return clip;
}

/** Gets recordings ready, so that the night does not wait for the network. */
export async function prepare(lines: string[], lang: Lang) {
  if (!context) return;
  const paths = [...new Set(lines.flatMap(clipsOf))].map((clip) => clipPath(clip, lang));
  // One after the other, to leave the connection free for the game.
  for (const path of paths) await load(path).catch(() => {});
}

export function speak(line: string, lang: Lang, volume: number) {
  hush();
  void say(line, lang, volume, latest);
}

export function hush() {
  latest += 1;
  for (const source of playing) source.stop();
  playing = [];
  window.speechSynthesis?.cancel();
  setTalking(false);
}

async function say(line: string, lang: Lang, volume: number, turn: number) {
  try {
    if (!context || !volumeKnob) throw new Error('Sound is not allowed yet');
    const clips = await Promise.all(clipsOf(line).map((clip) => load(clipPath(clip, lang))));
    // iPhones stop the sound after a call or a locked screen.
    if (context.state !== 'running') await context.resume();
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
    playing.at(-1)!.onended = () => { if (turn === latest) setTalking(false); };
  } catch {
    if (turn === latest) readAloud(line, lang, volume, turn);
  }
}

/** The device's own voice, for a line without a recording. */
function readAloud(line: string, lang: Lang, volume: number, turn: number) {
  if (!('speechSynthesis' in window)) return;
  const words = new SpeechSynthesisUtterance(line);
  words.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
  words.rate = 0.9;
  words.volume = volume / 100;
  words.onend = words.onerror = () => { if (turn === latest) setTalking(false); };
  setTalking(true);
  window.speechSynthesis.speak(words);
}
