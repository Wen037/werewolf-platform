import type { Lang } from '../shared/boards.ts';
import type { PastNote } from '../shared/protocol.ts';
import { grouped, reviewTexts, skillLine } from './review-text.ts';

const words = {
  zh: {
    you: '你', babies: (s: string) => `金宝宝：${s}`, mates: (s: string) => `狼队：${s}`, noVotes: '没有人选刀谁',
    hit: (s: string) => `被刀的是 ${s}`, nobodyHit: '没有人被刀', gun: '可以开枪', noGun: '不能开枪',
    lucky: (gift: string) => `收到${gift}`, exiled: (s: string, camp: string) => `昨天放逐的 ${s}是${camp}`,
    sealed: '不能用技能', packSealed: '狼队不能刀', stop: '。', colon: '：',
  },
  en: {
    you: 'you', babies: (s: string) => `Golden Babies: ${s}`, mates: (s: string) => `the pack: ${s}`, noVotes: 'nobody chose a target',
    hit: (s: string) => `attacked: ${s}`, nobodyHit: 'nobody was attacked', gun: 'you could shoot', noGun: 'you could not shoot',
    lucky: (gift: string) => `you got ${gift}`, exiled: (s: string, camp: string) => `yesterday’s exile, ${s}, is ${camp}`,
    sealed: 'you could not use your skill', packSealed: 'the pack could not kill', stop: '.', colon: ': ',
  },
};

/** One line for each night: what this player did and was told. */
export function pastLines(notes: PastNote[], me: number, lang: Lang): string[] {
  const t = reviewTexts[lang];
  const w = words[lang];
  // The pack is the same every night, so it is named once.
  const pack = notes.findIndex((n) => n.kind === 'pack');
  const line = (n: PastNote): string => {
    switch (n.kind) {
      case 'skill': return skillLine(n, lang);
      case 'babies': return w.babies(t.seats(n.seats));
      case 'pack': {
        const kills = grouped(n.votes).map(([target, by]) => t.pack(by.map((x) => (x === me ? w.you : t.seats([x]))).join(lang === 'zh' ? '、' : ', '), target === null ? null : t.seats([target])));
        return [...(notes[pack] === n ? [w.mates(t.seats(n.mates))] : []), ...(kills.length ? kills : [w.noVotes])].join(t.list);
      }
      case 'hit': return n.seats.length ? w.hit(t.seats(n.seats)) : w.nobodyHit;
      case 'gun': return n.works ? w.gun : w.noGun;
      case 'lucky': return w.lucky(t.gifts[n.gift] ?? n.gift);
      case 'exiled': return w.exiled(t.seats([n.seat]), n.camp === 'wolf' ? t.wolf : t.good);
      case 'sealed': return n.pack ? w.packSealed : w.sealed;
    }
  };
  const nights = [...new Set(notes.map((n) => n.night))];
  return nights.map((night) => `${t.night(night)}${w.colon}${notes.filter((n) => n.night === night).map(line).join(t.list)}${w.stop}`);
}
