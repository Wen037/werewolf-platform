import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allClips } from '../scripts/voice/lines.ts';
import { texts } from '../src/i18n.tsx';
import { lineFor } from '../src/voice.tsx';
import { pendingLines } from '../scripts/voice/pending.ts';
import { clipPath, clipsOf } from '../src/voice-clips.ts';

const missing = allClips.filter((clip) => !existsSync(`public${clip.path}`));

describe('recordings of the judge', () => {
  it('cuts a line between two numbers, at a comma if there is one', () => {
    expect(clipsOf('昨夜 3、7、12 号出局。5 号带走了 2 号。')).toEqual(['昨夜 3、', '7、', '12 号出局。', '5 号带走了', '2 号。']);
    expect(clipsOf('5 号是骑士，决斗 3 号。')).toEqual(['5 号是骑士，', '决斗 3 号。']);
    expect(clipsOf('票数：3 号 1.5 票，7 号 1 票。')).toEqual(['票数：3 号', '1.5 票，', '7 号', '1 票。']);
    expect(clipsOf('Seat 3 reveals: Wolf King. No vote today.')).toEqual(['Seat 3 reveals:', 'Wolf King.', 'No vote today.']);
  });

  it('loses no words when cutting', () => {
    const line = 'Seats 3, 7 tie. Each of you speaks twice. 是否发动技能？请 4 号警长移交警徽，或者撕掉。';
    expect(clipsOf(line).join('').replaceAll(' ', '')).toBe(line.replaceAll(' ', ''));
  });

  it('has a recording for every line that is not pending, and no others. If not, see "法官的录音" in README.md', () => {
    const pending = new Set((['zh', 'en'] as const).flatMap((lang) => pendingLines[lang].flatMap(clipsOf).map((words) => clipPath(words, lang))));
    expect(missing.filter((clip) => !pending.has(clip.path)).map((clip) => clip.words)).toEqual([]);
    const needed = new Set(allClips.map((clip) => clip.path));
    const files = (['zh', 'en'] as const).flatMap((lang) => readdirSync(`public/voice/${lang}`).map((file) => `/voice/${lang}/${file}`));
    expect(files.filter((file) => !needed.has(file))).toEqual([]);
  });

  it('lists no line as pending that is recorded already or that the judge does not say', () => {
    const paths = new Set(missing.map((clip) => clip.path));
    const done = (['zh', 'en'] as const).flatMap((lang) => pendingLines[lang].filter((line) => !clipsOf(line).some((words) => paths.has(clipPath(words, lang)))));
    expect(done).toEqual([]);
  });

  it('calls the first and the second Seer by number', () => {
    const call = (part: 'act' | 'close', step: string, lang: 'zh' | 'en') => lineFor({ kind: 'night', night: 1, part, step }, texts[lang], lang, '');
    expect(call('act', 'seer2', 'zh')).toBe('预言家 2 号，请睁眼。');
    expect(call('close', 'seer1', 'zh')).toBe('预言家 1 号，请闭眼。');
    expect(call('act', 'seer', 'zh')).toBe('预言家请睁眼。');
    expect(call('act', 'seer2', 'en')).toBe('Seer number 2, open your eyes.');
  });

  it('gives every part its own file', () => {
    expect(new Set(allClips.map((clip) => clip.path)).size).toBe(allClips.length);
    expect(clipPath('五', 'zh')).not.toBe(clipPath('五', 'en'));
  });
});
