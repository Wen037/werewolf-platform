/** The host's own music. It stays in this browser: it is never sent to the server or to other players. */

/** Seconds over which the end runs into the start. */
const JOIN = 0.6;
/** Quieter than this counts as silence at the ends. */
const SILENT = 0.003;
/** How loud any file is made on average, so that the judge stays louder. */
const LEVEL = 0.13;

export const MAX_BYTES = 30_000_000;
const MAX_SECONDS = 600;

export interface Loop {
  buffer: AudioBuffer;
  start: number;
  end: number;
  gain: number;
}

/** Leaves out silence at both ends and blends the last moments into the first, so the loop has no gap. */
export function makeLoop(buffer: AudioBuffer): Loop {
  const { sampleRate, length, duration } = buffer;
  if (duration > MAX_SECONDS) throw new Error('Too long');
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const loud = (i: number) => channels.some((c) => Math.abs(c[i]!) > SILENT);
  let first = 0;
  let last = length - 1;
  while (first < length && !loud(first)) first++;
  while (last > first && !loud(last)) last--;
  const end = last + 1;
  const join = Math.round(JOIN * sampleRate);
  if (end - first < join * 4) throw new Error('Too short');

  let sum = 0;
  for (const c of channels) {
    for (let i = first; i < end; i++) sum += c[i]! ** 2;
    for (let i = 0; i < join; i++) {
      const turn = ((i / join) * Math.PI) / 2;
      const at = end - join + i;
      c[at] = c[at]! * Math.cos(turn) + c[first + i]! * Math.sin(turn);
    }
  }
  const average = Math.sqrt(sum / channels.length / (end - first));
  // The end already holds the first moments, so each round goes on right after them.
  return { buffer, start: (first + join) / sampleRate, end: end / sampleRate, gain: Math.min(4, LEVEL / average) };
}

interface Kept { name: string; data: ArrayBuffer }
const KEY = 'night';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const asked = indexedDB.open('music', 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore('files');
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });
}

async function run<T>(mode: IDBTransactionMode, ask: (files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const work = db.transaction('files', mode);
      const asked = ask(work.objectStore('files'));
      work.oncomplete = () => resolve(asked.result);
      work.onerror = work.onabort = () => reject(work.error);
    });
  } finally {
    db.close();
  }
}

export const readFile = () => run<Kept | undefined>('readonly', (files) => files.get(KEY));
export const keepFile = (file: Kept) => run('readwrite', (files) => files.put(file, KEY));
export const dropFile = () => run('readwrite', (files) => files.delete(KEY));
