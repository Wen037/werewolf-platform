import { nameOn, roles, type Lang } from '../shared/boards.ts';
import type { GameView, SeatStatus } from '../shared/protocol.ts';
import { dayTexts } from './day-text.ts';

/** What a player was told about a seat, or what everyone was shown. Never a guess. */
export interface Known {
  role: string;
  /** Short enough for the top of a seat. */
  text: string;
  /** For a screen reader. */
  full: string;
  side: Side;
}
/** What this player thinks. */
export interface Guess { text: string; short: string; side: Side }
/** `plain` is for "good" without a role, `baby` for a Golden Baby, `third` for whoever is on nobody's side. */
export type Side = 'wolf' | 'good' | 'plain' | 'baby' | 'third';

/** A player who only seems to be on the good side. */
export const GOOD = 'good';

/** For the small badge of a guess. No two are the same. */
export const shortNames: Record<string, Record<Lang, string>> = {
  wolf: { zh: '狼', en: 'Wolf' }, wolfKing: { zh: '王', en: 'King' }, wolfBeauty: { zh: '美', en: 'Beau' }, nightmare: { zh: '魇', en: 'Mare' },
  bloodMoon: { zh: '血', en: 'Moon' }, phantomKing: { zh: '盗', en: 'Phan' }, awakenedGargoyle: { zh: '觉石', en: 'AGar' }, gargoyle: { zh: '石', en: 'Garg' },
  hiddenWolf: { zh: '觉隐', en: 'Hid' }, armorWolf: { zh: '甲', en: 'Arm' }, lurkingWolf: { zh: '隐', en: 'Lurk' }, masker: { zh: '假', en: 'Mask' },
  whiteWolfKing: { zh: '白王', en: 'WKin' }, awakenedWhiteWolfKing: { zh: '觉王', en: 'AWK' }, wolfWitch: { zh: '巫', en: 'WWit' },
  eclipseConsort: { zh: '蚀妃', en: 'Ecl' }, ravenClaw: { zh: '鸦爪', en: 'Rav' }, sequencePrince: { zh: '王子', en: 'Prin' }, alchemist: { zh: '炼', en: 'Alch' },
  seer: { zh: '预', en: 'Seer' }, witch: { zh: '女', en: 'Wit' }, hunter: { zh: '猎', en: 'Hunt' }, idiot: { zh: '白', en: 'Idi' }, guard: { zh: '守', en: 'Gua' },
  knight: { zh: '骑', en: 'Kni' }, magician: { zh: '魔', en: 'Mag' }, dreamer: { zh: '摄', en: 'Drea' }, mirror: { zh: '镜', en: 'Mir' }, gravekeeper: { zh: '墓', en: 'Grav' }, witcher: { zh: '猎魔', en: 'DHun' },
  pureLady: { zh: '纯', en: 'Pure' }, awakenedGuard: { zh: '觉守', en: 'AGua' }, crow: { zh: '鸦', en: 'Crow' }, foxKit: { zh: '子狐', en: 'Kit' }, pufferfish: { zh: '豚', en: 'Puff' }, whiteCat: { zh: '猫', en: 'Cat' }, bear: { zh: '熊', en: 'Bear' }, curseFox: { zh: '咒狐', en: 'Fox' },
  detective: { zh: '侦', en: 'Det' }, dog: { zh: '犬', en: 'Dog' }, dancer: { zh: '舞', en: 'Danc' }, merchant: { zh: '商', en: 'Mer' }, villager: { zh: '民', en: 'Vil' },
  lampSeer: { zh: '影', en: 'Shad' }, lonelyGirl: { zh: '混', en: 'Half' }, alpaca: { zh: '驼', en: 'Alp' }, scapegoat: { zh: '羊', en: 'Goat' }, copycat: { zh: '刻', en: 'Copy' },
  poisoner: { zh: '毒', en: 'Pois' }, maskedMan: { zh: '蒙', en: 'MMan' }, treasureMaster: { zh: '宝', en: 'Trea' },
  [GOOD]: { zh: '好人', en: 'Good' },
};
/** For a role that has another name on this board. */
const shortOn: Record<string, Record<string, Record<Lang, string>>> = { mechArmor: { hiddenWolf: { zh: '机', en: 'Mech' } } };
const shortName = (role: string, lang: Lang, board: string) => (shortOn[board]?.[role] ?? shortNames[role]!)[lang];

export const roleName = (role: string, lang: Lang, board: string) => (role === GOOD ? dayTexts[lang].markGood : roles[role] ? nameOn(role, board, lang) : '');
export const sideOf = (role: string): Side => (role === GOOD ? 'plain' : roles[role]?.camp === 'wolf' ? 'wolf' : roles[role]?.camp === 'third' ? 'third' : 'good');

const babyName: Record<Lang, string> = { zh: '金宝宝', en: 'Baby' };

/** English names are long, and a seat is small. */
const label = (role: string, lang: Lang, board: string) => {
  const name = roleName(role, lang, board);
  return name.length > 6 ? shortName(role, lang, board) : name;
};
const known = (role: string, lang: Lang, board: string): Known => ({ role, text: label(role, lang, board), full: roleName(role, lang, board), side: sideOf(role) });

/** The role that everyone at the table was shown. */
export const shownRole = (s: SeatStatus, lang: Lang, board: string) => (s.role ? known(s.role, lang, board) : undefined);

/** The Raven Claw is known to the pack before he belongs to it. */
const inPack = (mates: number[], roles: Record<number, string> = {}) => [...new Set([...mates, ...Object.keys(roles).map(Number)])];

/** By seat, only from what the server sent this player. What says most comes last. */
export function knownTo(game: GameView, mySeat: number, lang: Lang, board: string): Record<number, Known> {
  const all: Record<number, Known> = {};
  const { me } = game;
  const put = (seat: number, role: string) => { all[seat] = known(role, lang, board); };
  const baby = (seat: number) => { all[seat] = { role: 'baby', text: babyName[lang], full: babyName[lang], side: 'baby' }; };
  const pack = (seats: number[], names: Record<number, string> | undefined) => seats.forEach((x) => put(x, names?.[x] ?? 'wolf'));

  for (const n of me?.past ?? []) {
    if (n.kind === 'exiled') put(n.seat, n.camp);
    if (n.kind === 'babies') n.seats.forEach(baby);
    if (n.kind === 'skill' && (n.skill === 'check' || n.skill === 'mimic') && typeof n.result === 'string') put(n.targets[0]!, n.result);
  }
  const turn = me?.turn;
  for (const c of turn?.checked ?? []) put(c.seat, c.result);
  if (turn?.exiled) put(turn.exiled.seat, turn.exiled.camp);
  turn?.babies?.forEach(baby);
  for (const { seat, role } of game.seats) {
    // A role that this player learned says more than "good".
    if (role && !(role === GOOD && all[seat] && all[seat].side !== 'wolf')) put(seat, role);
  }
  // The pack knows which kind of wolf each of them is, which the table may not.
  if (me?.armed) pack(me.armed, undefined);
  for (const n of me?.past ?? []) {
    if (n.kind === 'pack') pack(inPack(n.mates, n.roles), n.roles);
    if (n.kind === 'sealed' && n.roles) pack(Object.keys(n.roles).map(Number), n.roles);
  }
  if (turn?.teammates) pack(inPack(turn.teammates, turn.packRoles), turn.packRoles);

  // More exact than what a check says.
  if (me?.neighbour) put(me.neighbour.seat, me.neighbour.role);

  const own = [...new Set(me?.cards.map((c) => c.role))];
  if (own.length) {
    // A lost wolf card still counts for the side.
    const side = me!.turned || [...me!.lost.map((c) => c.role), ...own].some((r) => sideOf(r) === 'wolf') ? 'wolf' : own.length === 1 ? sideOf(own[0]!) : 'good';
    all[mySeat] = { role: own.join('+'), text: own.length > 1 ? own.map((r) => shortName(r, lang, board)).join('+') : label(own[0]!, lang, board), full: own.map((r) => roleName(r, lang, board)).join('+'), side };
  }
  return all;
}

/** The player's own guess, for the corner of a seat. Left out where everyone was shown the role, or where it would repeat what is known. */
export const guessLook = (role: string | undefined, known: Known | undefined, shown: string | null, lang: Lang, board: string): { guess?: Guess } =>
  (!shown || shown === GOOD) && role && shortNames[role] && role !== known?.role ? { guess: { text: roleName(role, lang, board), short: shortName(role, lang, board), side: sideOf(role) } } : {};
