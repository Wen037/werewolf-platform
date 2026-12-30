import { expect, it } from 'vitest';
import { boards, castText, nameOn, roles, skillText, wordsOn } from '../shared/boards.ts';
import { introOf, pointsOf } from '../src/guide-text.ts';
import { texts } from '../src/i18n.tsx';
import { knownTo } from '../src/known.ts';
import { skillLine } from '../src/review-text.ts';
import { lineFor } from '../src/voice.tsx';
import { Table } from './table.ts';

const board = boards.find((b) => b.id === 'mechArmor')!;

it.each([['zh', '机械狼', '觉醒隐狼'], ['en', 'Mech Wolf', 'Hidden Wolf']] as const)('calls the Hidden Wolf the Mech Wolf on the board mechArmor, and nowhere else: %s', (lang, here, elsewhere) => {
  expect(nameOn('hiddenWolf', 'mechArmor', lang)).toBe(here);
  for (const b of boards) if (b.id !== 'mechArmor') expect(castText(b, lang)).not.toContain(here);
  expect(castText(boards.find((b) => b.id === 'mirror')!, lang)).toContain(elsewhere);
  const guide = [introOf(board)![lang], castText(board, lang), ...Object.keys(board.roles).flatMap((r) => [skillText(r, board.id)[lang], ...pointsOf(r, board, lang, texts[lang].mimicGives)])].join('\n');
  expect(guide).toContain(here);
  expect(guide).not.toContain(elsewhere);
  for (const part of ['act', 'close'] as const) expect(lineFor({ kind: 'night', night: 1, part, step: 'hiddenWolf' }, texts[lang], lang, 'mechArmor')).toContain(here);
  expect(skillLine({ skill: 'check', targets: [3], result: 'hiddenWolf' }, lang, 'mechArmor')).toContain(here);
  expect(skillLine({ skill: 'check', targets: [3], result: 'hiddenWolf' }, lang, 'mirror')).toContain(elsewhere);
});

it('shows that name on the own seat', () => {
  const t = Table.start('mechArmor', 15, 3);
  const wolf = t.who('hiddenWolf');
  const seat = t.seat(wolf);
  expect(knownTo(t.view(wolf).game!, seat, 'zh', 'mechArmor')[seat]).toMatchObject({ role: 'hiddenWolf', text: '机械狼', full: '机械狼' });
});

it('leaves other text alone', () => {
  for (const r of Object.keys(roles)) expect(wordsOn(roles[r]!.text.zh, 'mirror')).toBe(roles[r]!.text.zh);
});
