import { roles, type Lang } from '../shared/boards.ts';
import type { PastNote } from '../shared/protocol.ts';
import { grouped, reviewTexts, skillLine } from './review-text.ts';

const words = {
  zh: {
    you: '你', babies: (s: string) => `金宝宝：${s}`, mates: (s: string) => `狼队：${s}`, unused: '没用技能', noCharm: '空连', noVotes: '空刀',
    hit: (s: string) => `被刀的是 ${s}`, nobodyHit: '没有人被刀', gun: '可以开枪', noGun: '不能开枪',
    lucky: (gift: string) => `收到${gift}`, exiled: (s: string, camp: string) => `昨天放逐的 ${s}是${camp}`,
    chat: '聊天', says: (who: string, text: string) => `${who}：${text}`,
    sealed: '被恐惧，不能用技能', packSealed: '狼队不能刀',
  },
  en: {
    you: 'you', babies: (s: string) => `Golden Babies: ${s}`, mates: (s: string) => `the pack: ${s}`, unused: 'skill not used', noCharm: 'nobody charmed', noVotes: 'no kill',
    hit: (s: string) => `attacked: ${s}`, nobodyHit: 'nobody was attacked', gun: 'you could shoot', noGun: 'you could not shoot',
    lucky: (gift: string) => `you got ${gift}`, exiled: (s: string, camp: string) => `yesterday’s exile, ${s}, is ${camp}`,
    chat: 'chat', says: (who: string, text: string) => `${who}: ${text}`,
    sealed: 'blocked, no skill', packSealed: 'the pack could not kill',
  },
};

/** For each night, what this player did and was told, then what was written. */
export function pastLines(all: PastNote[], me: number, lang: Lang): { night: string; text: string }[] {
  const t = reviewTexts[lang];
  const w = words[lang];
  const chats = all.filter((n) => n.kind === 'chat');
  const notes = all.filter((n) => n.kind !== 'chat');
  // The pack is named the first night, and again when it changed.
  const packs = notes.flatMap((n) => {
    const seats = n.kind === 'pack' ? n.mates : n.kind === 'sealed' && n.roles ? Object.keys(n.roles).map(Number) : null;
    return seats ? [{ n, text: seats.map((x) => t.seats([x]) + ('roles' in n && n.roles?.[x] ? `${lang === 'zh' ? '' : ' '}${roles[n.roles[x]]!.name[lang]}` : '')).join(lang === 'zh' ? '、' : ', ') }] : [];
  });
  const packLine = (n: PastNote) => {
    const i = packs.findIndex((p) => p.n === n);
    return i >= 0 && packs[i]!.text !== packs[i - 1]?.text ? [w.mates(packs[i]!.text)] : [];
  };
  const line = (n: Exclude<PastNote, { kind: 'chat' }>): string => {
    switch (n.kind) {
      case 'skill': return skillLine(n, lang);
      case 'babies': return w.babies(t.seats(n.seats));
      case 'pack': {
        const groups = grouped(n.votes);
        const agreed = groups.length === 1 && groups[0]![1].length === n.mates.length ? groups[0]![0] : undefined;
        const kills = agreed !== undefined ? [agreed === null ? w.noVotes : t.pack('', t.seats([agreed]))] : groups.map(([target, by]) => t.pack(by.map((x) => (x === me ? w.you : t.seats([x]))).join(lang === 'zh' ? '、' : ', '), target === null ? null : t.seats([target])));
        return [...packLine(n), ...(kills.length ? kills : [w.noVotes])].join(t.list);
      }
      case 'hit': return n.seats.length ? w.hit(t.seats(n.seats)) : w.nobodyHit;
      case 'gun': return n.works ? w.gun : w.noGun;
      case 'lucky': return w.lucky(t.gifts[n.gift] ?? n.gift);
      case 'exiled': return w.exiled(t.seats([n.seat]), n.camp === 'wolf' ? t.wolf : t.good);
      case 'idle': return n.skill === 'charm' ? w.noCharm : w.unused;
      case 'sealed': return [...packLine(n), n.pack ? w.packSealed : w.sealed].join(t.list);
    }
  };
  const nights = [...new Set(all.map((n) => n.night))];
  return nights.flatMap((night) => {
    const text = notes.filter((n) => n.night === night).map(line).join(t.list);
    const lines = chats.filter((n) => n.night === night).flatMap((n) => n.lines).map((c) => w.says(c.seat === me ? w.you : t.seats([c.seat]), c.text));
    return [...(text ? [{ night: t.night(night), text }] : []), ...lines.map((said, i) => ({ night: i ? '' : w.chat, text: said }))];
  });
}

/** Whom the Hidden Wolf mimicked, and what it became. */
export function learnedFrom(notes: PastNote[]): { seat: number; role: string } | null {
  for (const n of notes) if (n.kind === 'skill' && n.skill === 'mimic' && typeof n.result === 'string') return { seat: n.targets[0]!, role: n.result };
  return null;
}
