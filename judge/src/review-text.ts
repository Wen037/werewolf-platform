import { findBoard, roles, type Lang } from '../shared/boards.ts';
import type { PublicEvent } from '../shared/protocol.ts';
import { stepName } from '../shared/steps.ts';
import type { Review, ReviewEvent } from '../shared/review.ts';
import { dayTexts } from './day-text.ts';

type Seats = (seats: number[]) => string;
interface Words {
  title: string;
  open: string;
  saving: string;
  share: string;
  shareText: (board: string, result: string) => string;
  guest: (days: number) => string;
  gone: string;
  goneText: string;
  day: (n: number) => string;
  night: (n: number) => string;
  quiet: string;
  allRoles: string;
  scores: string;
  play: string;
  discuss: string;
  retry: string;
  save: string;
  saveTxt: string;
  savePage: string;
  saved: string;
  saveFailed: string;
  /** WeChat's own browser cannot save files. */
  saveWeChat: string;
  online: string;
  seats: Seats;
  list: string;
  wolves: string;
  pack: (by: string, target: string | null) => string;
  packEnd: (target: string | null) => string;
  votes: (by: string, target: string | null) => string;
  election: string;
  exile: string;
  round2: string;
  good: string;
  wolf: string;
  checked: (seat: string, result: string) => string;
  /** Woke as this role. Whether that was right is left out where it is not known. */
  opened: (who: string, right?: boolean) => string;
  peeked: (seat: string, dancing: boolean) => string;
  mimicked: (seat: string, role: string) => string;
  gifts: Record<string, string>;
  /** What a skill did, by its name in the engine. */
  did: Record<string, (seats: string, gift: string) => string>;
  followed: (by: string, seat: string) => string;
}

const zh: Words = {
  title: '复盘',
  open: '查看复盘',
  saving: '正在保存复盘…',
  share: '分享复盘',
  shareText: (board, result) => `狼人杀复盘，${board}：${result}。`,
  guest: (days) => `这份复盘保留 ${days} 天。`,
  gone: '找不到这一局',
  goneText: '链接可能没复制完整，或者已经过了保留时间。',
  day: (n) => `第 ${n} 天`,
  night: (n) => `第 ${n} 夜`,
  quiet: '没有人用技能',
  allRoles: '全员身份',
  scores: '得分',
  play: '我也开一局',
  discuss: '去留言板聊这局',
  retry: '再试一次',
  save: '导出复盘',
  saveTxt: 'txt 版',
  savePage: '网页版',
  saved: '已导出，在「下载」里',
  saveFailed: '导出没有成功，请再试一次',
  saveWeChat: '微信里不能保存文件。请点右上角「…」，选择在浏览器打开，再导出。',
  online: '在线复盘',
  seats: (s) => `${s.join('、')} 号`,
  list: '，',
  wolves: '狼人',
  pack: (by, target) => (target ? `${by}刀 ${target}` : `${by}空刀`),
  packEnd: (target) => (target ? `最后刀 ${target}` : '最后空刀'),
  votes: (by, target) => (target ? `${by}投 ${target}` : `${by}弃票`),
  election: '选警长',
  exile: '放逐投票',
  round2: '平票再投',
  good: '好人',
  wolf: '狼人',
  checked: (seat, result) => `查验 ${seat}，${result}`,
  opened: (who, right) => `觉得自己是${who}，睁眼${right === undefined ? '' : right ? '，猜对了' : '，猜错了，出局'}`,
  peeked: (seat, dancing) => `看 ${seat}，${dancing ? '在舞池' : '不在舞池'}`,
  mimicked: (seat, role) => `模仿 ${seat}，${role}`,
  gifts: { poison: '毒药', check: '查验', guard: '守护' },
  did: {
    save: (s) => `用解药救 ${s}`,
    poison: (s) => `用毒药毒 ${s}`,
    guard: (s) => `守护 ${s}`,
    charm: (s) => `魅惑 ${s}`,
    fear: (s) => `恐惧 ${s}`,
    swap: (s) => `交换 ${s}`,
    dream: (s) => `让 ${s}梦游`,
    worship: (s) => `选 ${s}做榜样`,
    convert: (s) => `转化 ${s}`,
    converted: (s) => `${s}变成狼人阵营`,
    hunt: (s) => `狩猎 ${s}`,
    bite: (s) => `撕咬 ${s}`,
    knife: (s) => `刀 ${s}`,
    extraKnife: (s) => `多刀 ${s}`,
    cloak: () => '顶盾',
    slaughter: () => '用了完杀',
    dance: (s) => `和 ${s}共舞`,
    mask: (s) => `给 ${s}戴面具`,
    gift: (s, gift) => `送 ${s}${gift || '礼物'}`,
    curse: (s) => `诅咒 ${s}`,
    bewitch: (s) => `迷惑 ${s}`,
    wardByDay: (s) => `白天守护 ${s}`,
    induce: (s) => `引爆 ${s}`,
    eclipse: (s) => `封锁 ${s}`,
    bounced: (s) => `毒 ${s}，被守护弹回自己`,
    mirrored: (s) => `对 ${s}用的技能弹回自己`,
    mist: (s) => `未明之雾，圈 ${s}`,
    ravenJoined: () => '入狼队',
    ravenClaw: (s) => `觉醒爪击 ${s}`,
    revive: (s) => `法老之蛇救 ${s}`,
  },
  followed: (by, seat) => `机器人 ${by}跟了 ${seat}的票。`,
};

const en: Words = {
  title: 'Review',
  open: 'See the review',
  saving: 'Saving the review…',
  share: 'Share the review',
  shareText: (board, result) => `Werewolf review, ${board}: ${result}.`,
  guest: (days) => `This review is kept for ${days} days.`,
  gone: 'This game cannot be found',
  goneText: 'The link may be incomplete, or the review is no longer kept.',
  day: (n) => `Day ${n}`,
  night: (n) => `Night ${n}`,
  quiet: 'Nobody used a skill',
  allRoles: 'All roles',
  scores: 'Scores',
  play: 'Start my own game',
  discuss: 'Talk about it on the board',
  retry: 'Try again',
  save: 'Save the review',
  saveTxt: 'Text file',
  savePage: 'Web page',
  saved: 'Saved to your downloads',
  saveFailed: 'It was not saved. Try again',
  saveWeChat: 'WeChat cannot save files. Tap “…” at the top right, open this page in your browser, then save.',
  online: 'Online review',
  seats: (s) => `${s.length > 1 ? 'seats' : 'seat'} ${s.join(', ')}`,
  list: '; ',
  wolves: 'Wolves',
  pack: (by, target) => (target ? `${by}: kill ${target}` : `${by}: kill nobody`),
  packEnd: (target) => (target ? `in the end, ${target}` : 'in the end, nobody'),
  votes: (by, target) => (target ? `${by} voted for ${target}` : `${by} abstained`),
  election: 'Sheriff vote',
  exile: 'Exile vote',
  round2: 'Second vote',
  good: 'good',
  wolf: 'a wolf',
  checked: (seat, result) => `checked ${seat}: ${result}`,
  opened: (who, right) => `opens eyes as: ${who}${right === undefined ? '' : right ? ', right' : ', wrong and out'}`,
  peeked: (seat, dancing) => `looked at ${seat}: ${dancing ? 'dancing' : 'not dancing'}`,
  mimicked: (seat, role) => `mimicked ${seat} and became the ${role}`,
  gifts: { poison: 'a poison', check: 'a check', guard: 'a guard' },
  did: {
    save: (s) => `saved ${s} with the antidote`,
    poison: (s) => `poisoned ${s}`,
    guard: (s) => `guarded ${s}`,
    charm: (s) => `charmed ${s}`,
    fear: (s) => `blocked ${s}`,
    swap: (s) => `swapped ${s}`,
    dream: (s) => `made ${s} sleepwalk`,
    worship: (s) => `chose ${s} as idol`,
    convert: (s) => `turned ${s}`,
    converted: (s) => `${s} joined the wolf side`,
    hunt: (s) => `hunted ${s}`,
    bite: (s) => `bit ${s}`,
    knife: (s) => `killed ${s}`,
    extraKnife: (s) => `extra kill on ${s}`,
    cloak: () => 'raised the shield',
    slaughter: () => 'used Slaughter',
    dance: (s) => `danced with ${s}`,
    mask: (s) => `masked ${s}`,
    gift: (s, gift) => `gave ${s} ${gift || 'a gift'}`,
    curse: (s) => `cursed ${s}`,
    bewitch: (s) => `bewitched ${s}`,
    wardByDay: (s) => `guarded ${s} by day`,
    induce: (s) => `blew up ${s}`,
    eclipse: (s) => `locked ${s}`,
    bounced: (s) => `the poison for ${s} bounced off the guard`,
    mirrored: (s) => `the skill used on ${s} bounced back`,
    mist: (s) => `mist over ${s}`,
    ravenJoined: () => 'joined the pack',
    ravenClaw: (s) => `clawed ${s}`,
    revive: (s) => `saved ${s} with the snake`,
  },
  followed: (by, seat) => `The robot, ${by}, followed the vote of ${seat}.`,
};

export const reviewTexts: Record<Lang, Words> = { zh, en };

/** One line of the review: who or what, and what happened. */
export interface Line {
  who: string;
  text: string;
}

/** Of use to the server only, or shown elsewhere on the page. */
const HIDDEN = new Set(['nightSettled', 'hands', 'speakingOrder', 'gameOver', 'extraLife']);

export function linesOf(review: Review, when: { night: number } | { day: number }, lang: Lang): Line[] {
  const night = 'night' in when;
  return review.events
    .filter((e) => (night ? e.night === when.night : e.day === when.day) && !HIDDEN.has(e.type))
    .map((e) => (e.public ? dayLine(e, lang) : nightLine(e, review, lang)));
}

/** The parts of one day, in the order they were played. Some boards begin by day, and end before that night. */
export function partsOf(review: Review, n: number, lang: Lang): { title: string; dark: boolean; lines: Line[] }[] {
  const t = reviewTexts[lang];
  const lines = linesOf(review, { night: n }, lang);
  const night = { title: t.night(n), dark: true, lines: lines.length ? lines : [{ who: '', text: t.quiet }] };
  const light = linesOf(review, { day: n }, lang);
  const day = light.length ? [{ title: t.day(n), dark: false, lines: light }] : [];
  if (!findBoard(review.board)?.guess) return [night, ...day];
  return review.events.some((e) => e.night === n) ? [...day, night] : day;
}

function nightLine(e: ReviewEvent, review: Review, lang: Lang): Line {
  const t = reviewTexts[lang];
  const one = (seat: unknown) => t.seats([seat as number]);
  if (e.type === 'packKnife') {
    const groups = grouped(e.votes as Votes).map(([target, by]) => t.pack(t.seats(by), target === null ? null : one(target)));
    // When the pack disagreed, the votes alone do not say who was attacked.
    const end = groups.length === 1 ? [] : [t.packEnd(e.target ? one(e.target) : null)];
    return { who: t.wolves, text: capital([...groups, ...end].join(t.list)) };
  }
  const by = e.by as number;
  const name = roleNames(review.players[by - 1]!.roles, lang);
  const targets = (e.targets as number[] | undefined) ?? (e.target ? [e.target as number] : []);
  return { who: `${by} ${name}`, text: capital(skillLine({ skill: e.type, targets, result: e.result, choice: e.choice }, lang)) };

}

/** One use of a skill, without saying whose. */
export function skillLine({ skill, targets, result, choice }: { skill: string; targets: number[]; result?: unknown; choice?: unknown }, lang: Lang): string {
  const t = reviewTexts[lang];
  const seats = t.seats(targets);
  const name = () => (result === 'good' ? t.good : result === 'wolf' ? t.wolf : roles[result as string]!.name[lang]);
  if (skill === 'openEyes') return t.opened(stepName(choice as string)[lang], result as boolean | undefined);
  if (skill === 'check') return t.checked(seats, name());
  if (skill === 'peek') return t.peeked(seats, !!result);
  if (skill === 'mimic') return t.mimicked(seats, name());
  return t.did[skill]?.(seats, t.gifts[choice as string] ?? '') ?? skill;
}

function dayLine(e: ReviewEvent, lang: Lang): Line {
  const t = reviewTexts[lang];
  if (e.type === 'robotFollow') return { who: '', text: t.followed(t.seats([e.by as number]), t.seats([e.target as number])) };
  if (e.type !== 'sheriffVote' && e.type !== 'exileVote') {
    // The Blood Moon's self-destruct reads like any other.
    const event = e.type === 'bloodMoon' ? { ...e, type: 'selfDestruct' } : e;
    return { who: '', text: dayTexts[lang].news(event as unknown as PublicEvent) };
  }
  const text = grouped(e.votes as Votes).map(([target, by]) => t.votes(t.seats(by), target === null ? null : t.seats([target]))).join(t.list);
  return { who: e.round === 2 ? t.round2 : e.type === 'sheriffVote' ? t.election : t.exile, text: capital(text) };
}

/** What the top of a review says. */
export function headOfReview(review: Review, lang: Lang) {
  return {
    board: findBoard(review.board)!.name[lang],
    result: dayTexts[lang].won[review.winner] ?? dayTexts[lang].wonOther,
    date: new Date(review.endedAt).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-SG', { year: 'numeric', month: 'long', day: 'numeric' }),
  };
}

/** Every number a night or day of this game can have. */
export const daysOf = (review: Review) => Array.from({ length: Math.max(...review.events.map((e) => e.night ?? e.day ?? 1)) }, (_, i) => i + 1);

export const roleNames = (list: string[], lang: Lang) => list.map((r) => roles[r]!.name[lang]).join(' + ');
export const isWolf = (list: string[]) => list.some((r) => roles[r]!.camp === 'wolf');

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** What a score is made of. */
export const pointsText = (items: { key: string; points: number }[], lang: Lang) =>
  items.map((x) => `${dayTexts[lang].points[x.key] ?? x.key} ${signed(x.points)}`).join(lang === 'zh' ? '，' : ', ');

/** The highest score first. */
export function ranking(review: Review) {
  // Games from before this rule can have several.
  const oneMvp = review.players.filter((p) => p.mvp).length === 1;
  return [...review.players].sort((a, b) => b.score - a.score || a.seat - b.seat).map((p) => ({ ...p, mvp: p.mvp && oneMvp }));
}

type Votes = Record<string, number | null>;
/** Who chose whom, the most chosen first and nobody last. */
export function grouped(votes: Votes): [number | null, number[]][] {
  const groups = new Map<number | null, number[]>();
  for (const [seat, target] of Object.entries(votes)) groups.set(target, [...(groups.get(target) ?? []), Number(seat)]);
  return [...groups].sort(([a, x], [b, y]) => Number(a === null) - Number(b === null) || y.length - x.length);
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
