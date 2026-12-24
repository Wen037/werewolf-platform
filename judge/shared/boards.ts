import boardData from './data/boards.json' with { type: 'json' };
import roleData from './data/roles.json' with { type: 'json' };

export type Lang = 'zh' | 'en';
export type Text = Record<Lang, string>;
export type Camp = 'wolf' | 'god' | 'villager';

/** Names and role counts to show. The ids are the engine's, and a test keeps the counts equal to the engine's boards. */
export interface Board {
  id: string;
  name: Text;
  players: number;
  cardsEach: number;
  roles: Record<string, number>;
}

export const boards = boardData as unknown as Board[];
export const roles = roleData as Record<string, { name: Text; camp: Camp; text: Text }>;

/** A preset, or a board the host put together. */
export const findBoard = (id: unknown): Board | undefined => boards.find((b) => b.id === id) ?? readCustom(id);

/*
 * Boards the host puts together. The id says everything, such as custom:wolf3-seer1-villager4,
 * so rooms and stored games keep working without another field.
 */
const CUSTOM = 'custom:';
export const isCustom = (id: string) => id.startsWith(CUSTOM);
export const PLAYERS_MIN = 6;
export const PLAYERS_MAX = 18;
/** These may be dealt to several players. Two of any other role would see each other at night. */
const MANY = ['wolf', 'villager'];
/** Only make sense when everyone has two cards. */
const TWO_CARDS = ['copycat', 'lurkingWolf'];
/** Who can do nothing without someone else. */
export const partners: Record<string, string> = { dog: 'detective', lampSeer: 'seer', masker: 'dancer' };
/** These wolves do not wake with the pack. */
const LONERS = ['gargoyle', 'hiddenWolf', 'masker'];

/** What the host can choose from, besides plain wolves and villagers. */
export const choicesOf = (camp: Camp) => Object.keys(roles).filter((r) => roles[r]!.camp === camp && !MANY.includes(r) && !TWO_CARDS.includes(r));

/** The same roles always give the same id, in whatever order they were chosen. */
export const customId = (counts: Record<string, number>) => CUSTOM + Object.keys(roles).filter((r) => counts[r]).map((r) => r + counts[r]).join('-');

/** A robot plays a villager or a plain wolf, so the board needs both. */
export const robotFits = ({ cardsEach, roles: r }: Board): boolean => cardsEach === 1 && !!r.wolf && !!r.villager;

const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

function readCustom(id: unknown): Board | undefined {
  if (typeof id !== 'string' || !isCustom(id)) return undefined;
  const counts: Record<string, number> = {};
  for (const part of id.slice(CUSTOM.length).split('-')) {
    const [, role, n] = /^([a-zA-Z]+)([1-9]\d?)$/.exec(part) ?? [];
    if (!role || !Object.hasOwn(roles, role)) return undefined;
    counts[role] = Number(n);
  }
  if (customId(counts) !== id) return undefined;
  const board = { id, name: { zh: '', en: '' }, players: Object.values(counts).reduce((a, n) => a + n), cardsEach: 1, roles: counts };
  const c = campCounts(board);
  return { ...board, name: { zh: `自定义 ${c.wolf} 狼 ${c.god} 神 ${c.villager} 民`, en: `Custom: ${count(c.wolf, 'wolf', 'wolves')}, ${count(c.god, 'special', 'specials')}, ${count(c.villager, 'villager', 'villagers')}` } };
}

export type BoardProblem = 'badPlayers' | 'badRoles' | 'tooManyWolves' | 'noPack' | 'noPartner';
/** Why nobody can play a custom board, or null. The page tells the host, and the server refuses it. */
export function boardProblem(board: Board): { code: BoardProblem; role?: string } | null {
  if (!isCustom(board.id)) return null;
  if (board.players < PLAYERS_MIN || board.players > PLAYERS_MAX) return { code: 'badPlayers' };
  if (Object.entries(board.roles).some(([r, n]) => TWO_CARDS.includes(r) || (n > 1 && !MANY.includes(r)))) return { code: 'badRoles' };
  const alone = Object.keys(partners).find((r) => board.roles[r] && !board.roles[partners[r]!]);
  if (alone) return { code: 'noPartner', role: alone };
  if (!Object.keys(board.roles).some((r) => roles[r]!.camp === 'wolf' && !LONERS.includes(r))) return { code: 'noPack' };
  return campCounts(board).wolf * 2 >= board.players ? { code: 'tooManyWolves' } : null;
}

/** Everyone in the game, as in "Werewolf×3, Seer". */
export const castText = (board: Board, lang: Lang) =>
  Object.entries(board.roles).map(([id, n]) => roles[id]!.name[lang] + (n > 1 ? `×${n}` : '')).join(lang === 'zh' ? '、' : ', ');

export function campCounts(board: Board): Record<Camp, number> {
  const counts = { wolf: 0, god: 0, villager: 0 };
  for (const [role, n] of Object.entries(board.roles)) counts[roles[role]!.camp] += n;
  return counts;
}

/** What a role can do on this board. The Scapegoat's usual text is about two cards. The witch differs too: 12-player boards never let her save herself, smaller ones do on the first night. */
export function skillText(role: string, board: string): Text {
  const text = roles[role]!.text;
  const { players, cardsEach } = findBoard(board)!;
  if (role === 'scapegoat' && cardsEach === 1) return { zh: '放逐投票再次平票时，由你出局。', en: 'When the exile vote ties a second time, you are out.' };
  if (role !== 'witch') return text;
  return players >= 12
    ? { zh: '解药、毒药各一瓶，每晚最多用一瓶。不能自救。', en: 'One antidote, one poison, one potion a night. You cannot save yourself.' }
    : { zh: '解药、毒药各一瓶，每晚最多用一瓶。只有第一夜可以自救。', en: 'One antidote, one poison, one potion a night. You can save yourself on night 1 only.' };
}
