import type { Lang } from '../shared/boards.ts';

/** Seats and votes in a line. Two of them in one recording would need a recording for every pair, so a line is cut between them. */
const NUMBER = /\d+(?:\.\d+)?/g;

/** Every role can follow the first three, so the role is a recording of its own. The last sentence is long, and clearer in two. */
const CUT = /(?<=翻牌，|: )|(?<=翻牌为)(?!.*顶盾)|(?=请警下玩家)/;

/** Cuts a line into the parts that are recorded one by one: whole sentences, and no part with more than one number. */
export function clipsOf(line: string): string[] {
  const sentences = line.match(/.+?(?:[。？！]|[.?!](?=\s|$)|$)/g) ?? [];
  return sentences.flatMap((sentence) => sentence.split(CUT)).flatMap((sentence) => {
    const parts: string[] = [];
    let start = 0;
    const numbers = [...sentence.matchAll(NUMBER)];
    numbers.slice(1).forEach((next, i) => {
      const last = numbers[i]!;
      const between = sentence.slice(last.index + last[0].length, next.index);
      // After a comma the voice pauses anyway, so cut there if there is one.
      const comma = Math.max(...['，', '、', ',', ';'].map((c) => between.lastIndexOf(c)));
      const cut = comma < 0 ? next.index : last.index + last[0].length + comma + 1;
      parts.push(sentence.slice(start, cut));
      start = cut;
    });
    return [...parts, sentence.slice(start)];
  }).map((part) => part.trim()).filter(Boolean);
}

/** Where the recording of this part is. The name comes from the words, so new words never play an old recording. */
export function clipPath(clip: string, lang: Lang): string {
  // FNV-1a, 64 bits.
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(clip)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return `/voice/${lang}/${hash.toString(16).padStart(16, '0')}.mp3`;
}
