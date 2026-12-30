import boardData from './data/boards.json' with { type: 'json' };
import roleData from './data/roles.json' with { type: 'json' };

export type Lang = 'zh' | 'en';
export type Text = Record<Lang, string>;
/** `third` is on nobody's side. */
export type Camp = 'wolf' | 'god' | 'villager' | 'third';

/** Names and role counts to show. The ids are the engine's, and a test keeps the counts equal to the engine's boards. */
export interface Board {
  id: string;
  name: Text;
  players: number;
  cardsEach: number;
  roles: Record<string, number>;
  /** Nobody knows their own role, only the next player's. The day comes first, and at night everyone guesses when to wake. */
  guess?: true;
  /** Cards nobody is dealt: one of each group, by chance. `roles` counts them too. */
  buries?: string[][];
  /** Steps that take another time here than in `steps.ts`, unless the host changes it. */
  seconds?: Record<string, number>;
}

export const boards = boardData as unknown as Board[];
export const roles = roleData as Record<string, { name: Text; camp: Camp; text: Text }>;

/** Some boards call a role by another name. What it does and its id stay the same. */
const namesOn: Record<string, Record<string, Text>> = {
  mechArmor: { hiddenWolf: { zh: '机械狼', en: 'Mech Wolf' } },
  treasure: { mirror: { zh: '通灵师', en: 'Psychic' } },
};
/** The boards that do. */
export const renaming = Object.keys(namesOn);
export const nameOn = (role: string, board: string, lang: Lang): string => (namesOn[board]?.[role] ?? roles[role]!.name)[lang];
/** Written text that mentions such a role, with the name it has on this board. */
export const wordsOn = (text: string, board: string): string =>
  Object.entries(namesOn[board] ?? {}).reduce((all, [role, name]) => all.replaceAll(roles[role]!.name.zh, name.zh).replaceAll(roles[role]!.name.en, name.en), text);

/** A preset, or a board the host put together. */
export const findBoard = (id: unknown): Board | undefined => boards.find((b) => b.id === id) ?? readCustom(id);

/*
 * Boards the host puts together. The id says everything, such as custom:wolf3-seer1-villager4,
 * or custom:guess:wolf3-seer1-villager4 to play it like "guessRoles" and custom:two:… to play it like "dualIdentity",
 * so rooms and stored games keep working without another field.
 */
const CUSTOM = 'custom:';
/** How a custom board is played: the usual way, not knowing your own role, or with two cards each. */
export type Mode = 'usual' | 'guess' | 'two';
export const modeOf = (board: Board): Mode => (board.guess ? 'guess' : board.cardsEach > 1 ? 'two' : 'usual');
export const isCustom = (id: string) => id.startsWith(CUSTOM);
export const PLAYERS_MIN = 6;
export const PLAYERS_MAX = 18;
/** The plain ones, who fill up a board. */
const MANY = ['wolf', 'villager'];
/**
 * Special wolves that may be dealt to several players: they know each other from the pack, and each uses their own skill.
 * Two of any other role would see each other at night, or decide more than the rules say. The Nightmare could stop another
 * Nightmare in the same step, the Awakened Gargoyle turns one player a game, and wolves who keep to themselves know nobody.
 */
const SEVERAL = ['wolfKing', 'whiteWolfKing', 'awakenedWhiteWolfKing', 'wolfWitch', 'eclipseConsort', 'wolfBeauty', 'phantomKing', 'bloodMoon'];
export const canRepeat = (role: string) => SEVERAL.includes(role);
/** Only make sense when everyone has two cards. */
const TWO_CARDS = ['copycat', 'lurkingWolf'];
/** Needs the cards that nobody was dealt, which only a preset has. */
const PRESET_ONLY = ['treasureMaster'];
/** Who can do nothing without someone else. */
export const partners: Record<string, string> = { dog: 'detective', lampSeer: 'seer', masker: 'dancer' };
/** These wolves do not wake with the pack. */
const LONERS = ['gargoyle', 'hiddenWolf', 'armorWolf', 'masker', 'ravenClaw'];
/** Wolves who may mimic one player and learn that skill. */
export const MIMICS = ['hiddenWolf', 'armorWolf'];
/**
 * Where nobody knows their own role, everyone finds out by waking when the role is called. Wolves wake with the pack, whichever
 * kind they are, and roles without anything to do at night get a call of their own (`joins` in the engine). These do not fit yet:
 * the gift may go to somebody who does not know their own skill, two Seers would see each other wake, and a turned player no longer is
 * what they were told.
 */
const NOT_GUESSABLE = ['merchant', 'lampSeer', 'awakenedGargoyle', 'poisoner', 'maskedMan'];

/**
 * Turning the last Golden Baby into a wolf would leave the wolves no way to win.
 * What the others do on losing one card of two has never been decided.
 */
const ONE_CARD = [
  'awakenedGargoyle', 'whiteWolfKing', 'awakenedWhiteWolfKing', 'wolfWitch', 'pureLady', 'awakenedGuard', 'crow', 'foxKit', 'pufferfish', 'whiteCat', 'bear', 'alpaca', 'curseFox',
  'eclipseConsort', 'ravenClaw', 'sequencePrince', 'alchemist', 'armorWolf', 'poisoner', 'maskedMan',
];
const fits = (role: string, mode: Mode) => !PRESET_ONLY.includes(role) && (mode === 'two' ? !ONE_CARD.includes(role) : !TWO_CARDS.includes(role) && !(mode === 'guess' && NOT_GUESSABLE.includes(role)));

/** What the host can choose from, besides plain wolves and villagers. */
export const choicesOf = (camp: Camp, mode: Mode = 'usual') => Object.keys(roles).filter((r) => roles[r]!.camp === camp && !MANY.includes(r) && fits(r, mode));

/** The same roles always give the same id, in whatever order they were chosen. */
export const customId = (counts: Record<string, number>, mode: Mode = 'usual') => CUSTOM + (mode === 'usual' ? '' : `${mode}:`) + Object.keys(roles).filter((r) => counts[r]).map((r) => r + counts[r]).join('-');

/** The same number of players and as many of the same roles as fit, played another way. Villagers fill up the rest. */
export function withMode(board: Board, mode: Mode): string {
  const { villager: _, ...counts } = board.roles;
  const cards = board.players * (mode === 'two' ? 2 : 1);
  const total = (camp?: Camp) => Object.entries(counts).reduce((a, [r, n]) => a + (!camp || roles[r]!.camp === camp ? n : 0), 0);
  for (const role of Object.keys(counts).filter((r) => !fits(r, mode))) {
    if (roles[role]!.camp === 'wolf' && role !== 'lurkingWolf') counts.wolf = (counts.wolf ?? 0) + counts[role]!;
    delete counts[role];
  }
  if (mode === 'two' && board.cardsEach === 1) {
    // Twice the cards need more roles: those of the preset board, as far as there is room.
    const preset = boards.find((b) => b.cardsEach === 2 && b.players === board.players) ?? boards.find((b) => b.id === 'dualIdentity')!;
    // A host who chose no special wolf gets the preset's in place of a plain one.
    const plain = total('wolf') === counts.wolf;
    for (const role of Object.keys(preset.roles).filter((r) => !MANY.includes(r) && !counts[r])) {
      if (roles[role]!.camp === 'wolf') {
        if (plain) Object.assign(counts, { wolf: counts.wolf! - 1, [role]: 1 });
      } else if (cards - total() > cards / 3) counts[role] = 1;
    }
  } else if (mode !== 'two' && board.cardsEach === 2) {
    // Half the cards: the last specials go, until there are about as many villagers.
    const room = Math.ceil((cards - total('wolf')) / 2);
    for (const role of Object.keys(roles).reverse()) if (counts[role] && roles[role]!.camp !== 'wolf' && total() - total('wolf') > room) delete counts[role];
  }
  return customId({ ...counts, villager: Math.max(0, cards - total()) }, mode);
}

/** Somebody can become sheriff, so the host decides where the talk starts. */
export const sheriffRuns = ({ guess }: Board): boolean => !guess;

/** A wolf who mimics can learn the Guard's skill, and somebody can use poison, so the host decides what happens when they meet. The Merchant may give a poison away. */
export const wolfCanGuard = ({ roles: r }: Board): boolean => MIMICS.some((x) => r[x]) && !!r.guard && !!(r.witch || r.poisoner || r.merchant);

/** A robot plays a villager or a plain wolf, so the board needs both. It cannot talk, so it cannot tell the next player a role. */
export const robotFits = ({ cardsEach, guess, roles: r }: Board): boolean => cardsEach === 1 && !guess && !!r.wolf && !!r.villager;

const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

function readCustom(id: unknown): Board | undefined {
  if (typeof id !== 'string' || !isCustom(id)) return undefined;
  const mode = (['guess', 'two'] as const).find((m) => id.startsWith(`${CUSTOM}${m}:`)) ?? 'usual';
  const counts: Record<string, number> = {};
  for (const part of id.slice(CUSTOM.length + (mode === 'usual' ? 0 : mode.length + 1)).split('-')) {
    const [, role, n] = /^([a-zA-Z]+)([1-9]\d?)$/.exec(part) ?? [];
    if (!role || !Object.hasOwn(roles, role)) return undefined;
    counts[role] = Number(n);
  }
  if (customId(counts, mode) !== id) return undefined;
  const cardsEach = mode === 'two' ? 2 : 1;
  const board: Board = { id, name: { zh: '', en: '' }, players: Object.values(counts).reduce((a, n) => a + n) / cardsEach, cardsEach, roles: counts, ...(mode === 'guess' && { guess: true }) };
  const way = { usual: { zh: '', en: '' }, guess: { zh: '谍影重重', en: ' Shadow Spies' }, two: { zh: '金宝宝', en: ' Golden Baby' } }[mode];
  const c = campCounts(board);
  return { ...board, name: { zh: `自定义${way.zh} ${c.wolf} 狼 ${c.god} 神 ${c.villager} 民${c.third ? ` ${c.third} 第三方` : ''}`, en: `Custom${way.en}: ${count(c.wolf, 'wolf', 'wolves')}, ${count(c.god, 'special', 'specials')}, ${count(c.villager, 'villager', 'villagers')}${c.third ? `, ${c.third} on no side` : ''}` } };
}

export type BoardProblem = 'badPlayers' | 'badRoles' | 'tooManyWolves' | 'noPack' | 'noPartner' | 'noGuess' | 'tooManyWolfCards' | 'noBabies';
/** Why nobody can play a custom board, or null. The page tells the host, and the server refuses it. */
export function boardProblem(board: Board): { code: BoardProblem; role?: string } | null {
  if (!isCustom(board.id)) return null;
  const mode = modeOf(board);
  if (board.players < PLAYERS_MIN || board.players > PLAYERS_MAX || !Number.isInteger(board.players)) return { code: 'badPlayers' };
  if (Object.entries(board.roles).some(([r, n]) => !(mode === 'guess' || fits(r, mode)) || (n > 1 && !MANY.includes(r) && !canRepeat(r)))) return { code: 'badRoles' };
  const known = mode === 'guess' && Object.keys(board.roles).find((r) => !fits(r, mode));
  if (known) return { code: 'noGuess', role: known };
  const alone = Object.keys(partners).find((r) => board.roles[r] && !board.roles[partners[r]!]);
  if (alone) return { code: 'noPartner', role: alone };
  if (!Object.keys(board.roles).some((r) => roles[r]!.camp === 'wolf' && (mode === 'guess' || !LONERS.includes(r)))) return { code: 'noPack' };
  const wolves = campCounts(board).wolf * 2;
  if (mode !== 'two') return wolves >= board.players ? { code: 'tooManyWolves' } : null;
  if (wolves > board.players) return { code: 'tooManyWolfCards' };
  // One player has to get two of them.
  return (board.roles.villager ?? 0) < 2 ? { code: 'noBabies' } : null;
}

/** How many of each role are dealt. Where one of several roles is left out by chance, all of them count, because anyone may be there. */
export function dealtRoles({ roles, buries = [] }: Board): Record<string, number> {
  const left = { ...roles };
  for (const group of buries) if (group.length === 1) left[group[0]!]!--;
  return left;
}

/** Everyone in the game, as in "Werewolf×3, Seer". */
export function castText(board: Board, lang: Lang): string {
  const list = lang === 'zh' ? '、' : ', ';
  const all = dealtRoles(board);
  const name = (id: string) => nameOn(id, board.id, lang) + (all[id]! > 1 ? `×${all[id]}` : '');
  const groups = (board.buries ?? []).filter((g) => g.length > 1);
  const some = groups.map((g) => g.map(name).join(list) + (lang === 'zh' ? `（${g.length} 选 ${g.length - 1}）` : ` (${g.length - 1} of these ${g.length})`));
  return [...some, ...Object.keys(all).filter((id) => !groups.some((g) => g.includes(id))).map(name)].join(list);
}

export function campCounts(board: Board): Record<Camp, number> {
  const counts = { wolf: 0, god: 0, villager: 0, third: 0 };
  for (const [role, n] of Object.entries(board.roles)) counts[roles[role]!.camp] += n;
  for (const [role] of board.buries ?? []) counts[roles[role!]!.camp]--;
  return counts;
}

/** What is different where everyone guesses their own role: wolves who keep to themselves on other boards wake with the pack. */
const guessTexts: Record<string, Text> = {
  gargoyle: { zh: '猜对后每晚和狼队一起刀人。从下一夜起，每晚还能查一人的具体身份。', en: 'Kills with the pack once you guessed right. From the next night on, also sees one exact role a night.' },
  hiddenWolf: { zh: '猜对后每晚和狼队一起刀人。从下一夜起，一局一次，可以模仿一人，学会他的技能。', en: 'Kills with the pack once you guessed right. From the next night on, may mimic one player once a game and learn that skill.' },
  armorWolf: { zh: '猜对后每晚和狼队一起刀人。从下一夜起，一局一次，可以模仿一人，学会他的技能。在觉醒隐狼之后行动。', en: 'Kills with the pack once you guessed right. From the next night on, may mimic one player once a game and learn that skill. Acts after the Hidden Wolf.' },
  ravenClaw: { zh: '猜对后每晚和狼队一起刀人。入夜时场上狼人不超过两只，你就得到一次挡不住的觉醒爪击。', en: 'Kills with the pack once you guessed right. When two wolves or fewer are left at nightfall, you get one kill that nothing can stop.' },
  masker: { zh: '猜对后每晚和狼队一起刀人。从第二夜起，还能给一人戴面具，让他在舞池里换阵营。', en: "Kills with the pack once you guessed right. From night 2, a mask also flips a dancer's side." },
  detective: { zh: '白天可以翻牌，发言结束后必须指定一人出局。超时算违规离场，当天没人出局。', en: 'Reveals by day, then must remove one player. Out of time is a foul: the Detective leaves the table and nobody is removed.' },
  lonelyGirl: { zh: '猜对的那一夜必须选一个榜样，跟着他的阵营一起赢。没选就由系统随机选。', en: 'The night you guess right, you must pick an idol, and you win with that side. No pick means a random one.' },
};
/** What a role can do on this board. The Scapegoat's usual text is about two cards. The witch differs too: 12-player boards never let her save herself, smaller ones do on the first night. Where the game starts by day she never may. */
export function skillText(role: string, board: string): Text {
  const text = roles[role]!.text;
  const { players, cardsEach, guess } = findBoard(board)!;
  if (role === 'scapegoat' && cardsEach === 1) return { zh: '放逐投票再次平票时，由你出局。', en: 'When the exile vote ties a second time, you are out.' };
  if (guess && guessTexts[role]) return guessTexts[role];
  if (role === 'mirror' && board === 'treasure') return { zh: '每晚查一人的具体身份，可以重复查同一个人。', en: 'Sees one exact role a night. May check the same player again.' };
  if (role !== 'witch') return { zh: wordsOn(text.zh, board), en: wordsOn(text.en, board) };
  return players >= 12 || guess
    ? { zh: '解药、毒药各一瓶，每晚最多用一瓶。不能自救。', en: 'One antidote, one poison, one potion a night. You cannot save yourself.' }
    : { zh: '解药、毒药各一瓶，每晚最多用一瓶。只有第一夜可以自救。', en: 'One antidote, one poison, one potion a night. You can save yourself on night 1 only.' };
}
