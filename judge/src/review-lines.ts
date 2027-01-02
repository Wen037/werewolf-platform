import { findBoard, nameOn, roles, type Lang } from '../shared/boards.ts';
import type { PublicEvent } from '../shared/protocol.ts';
import type { Review, ReviewEvent } from '../shared/review.ts';
import { stepName } from '../shared/steps.ts';
import { manualTexts } from './manual-text.ts';
import { grouped, reviewTexts, roleNames } from './review-text.ts';

/** One line of the review: who or what, and what happened. */
export interface Line {
  who: string;
  text: string;
  /** `who` is the name of a vote or of the pack, not a player. */
  heading?: true;
}

/** Everything but a list of seats fits in this many characters in Chinese. */
export const LINE_MAX = 10;

type News = Exclude<PublicEvent, { type: 'sheriffVote' | 'exileVote' | 'gameOver' }>;
type Vote = 'sheriffVote' | 'exileVote' | 'again';
interface Words {
  seat: (n: number) => string;
  list: string;
  votes: Record<Vote, string>;
  vote: (by: string, target: number | null) => string;
  knife: (by: string, target: number | null) => string;
  knifeEnd: (target: number | null) => string;
  followed: (by: number, target: number) => string;
  /** `as` is only told when it was wrong: when it was right, it is the player's own role. */
  woke: (right: boolean | undefined, as: string) => string;
  checked: (seat: string, result: string) => string;
  peeked: (seat: string, dancing: boolean) => string;
  mimicked: (seat: string, role: string) => string;
  picked: (role: string) => string;
  gifts: Record<string, string>;
  /** What a skill did, by its name in the engine. The long words are in review-text.ts. */
  did: Record<string, (seats: string, gift: string) => string>;
  news: (e: News) => string;
}

const zh: Words = {
  seat: (n) => `${n}号`,
  list: '，',
  votes: { sheriffVote: '警长票', exileVote: '放逐票', again: '平票再投' },
  vote: (by, target) => (target === null ? `${by}弃票` : `${by}投${target}`),
  knife: (by, target) => (target === null ? `${by}空刀` : `${by}刀${target}`),
  knifeEnd: (target) => (target === null ? '最后空刀' : `最后刀${target}`),
  followed: (by, target) => `机器人${by}跟${target}票`,
  woke: (right, as) => (right === false ? `睁${as}失败` : `睁眼${right ? '成功' : ''}`),
  checked: (seat, result) => `验${seat}${result}`,
  peeked: (seat, dancing) => `看${seat}${dancing ? '在' : '不在'}舞池`,
  mimicked: (seat, role) => `学${seat}${role}`,
  picked: (role) => `选${role}`,
  gifts: { poison: '毒药', check: '查验', guard: '守护' },
  did: {
    save: (s) => `救${s}`,
    poison: (s) => `毒${s}`,
    guard: (s) => `守${s}`,
    charm: (s) => `魅惑${s}`,
    fear: (s) => `恐惧${s}`,
    swap: (s) => `交换${s}`,
    dream: (s) => `摄梦${s}`,
    worship: (s) => `榜样${s}`,
    convert: (s) => `转化${s}`,
    converted: (s) => `${s}变狼队`,
    hunt: (s) => `狩猎${s}`,
    bite: (s) => `撕咬${s}`,
    knife: (s) => `刀${s}`,
    extraKnife: (s) => `额外狼刀${s}`,
    cloak: () => '顶盾',
    slaughter: () => '完杀',
    dance: (s) => `共舞${s}`,
    mask: (s) => `面具给${s}`,
    gift: (s, gift) => `送${s}${gift || '礼物'}`,
    curse: (s) => `诅咒${s}`,
    bewitch: (s) => `迷惑${s}`,
    wardByDay: (s) => `白天守${s}`,
    induce: (s) => `引爆${s}`,
    eclipse: (s) => `封锁${s}`,
    bounced: (s) => `毒${s}弹回`,
    mirrored: (s) => `对${s}被反弹`,
    mist: (s) => `雾圈${s}`,
    ravenJoined: () => '入狼队',
    ravenClaw: (s) => `爪击${s}`,
    revive: (s) => `蛇救${s}`,
  },
  news(e) {
    switch (e.type) {
      case 'signup': return e.seats.length ? `${dots(e.seats)}上警` : '无人上警';
      case 'nightDeaths': return e.seats.length ? `夜死${dots(e.seats)}` : '平安夜';
      case 'followed': return `${dots(e.seats)}跟着出局`;
      case 'withdraw': return `${e.seat}号退水`;
      case 'sheriffElected': return `${e.seat}号当选警长`;
      case 'idiotRevealed': return `${e.seat}号白痴翻牌`;
      case 'stayed':
      case 'lastStand': return `${e.seat}号留在场上`;
      case 'standIn': return `${e.seat}号是替罪羊`;
      case 'disqualified': return `${e.seat}号违规离场`;
      case 'badgeTaken': return `${e.seat}号侦探拿警徽`;
      case 'exiled': return `${e.seat}号放逐`;
      case 'induced': return `${e.seat}号被引爆`;
      case 'selfDestruct': return `${e.seat}号自爆`;
      case 'boomFailed': return `${e.seat}号自爆失败`;
      case 'induceFailed': return `引爆${e.seat}号失败`;
      case 'badgeLost': return '警徽流失';
      case 'electionPaused': return '竞选明天继续';
      case 'noLastWords': return '没有遗言';
      case 'noExile': return '无人放逐';
      case 'exileHeld': return `${e.seat}号免疫放逐`;
      case 'cardLost': return `${e.seat}号掉牌`;
      case 'revealed': return e.shielded ? `${e.seat}号顶盾没出局` : `${e.seat}号${name(e.role, 'zh')}${e.dead ? '出局' : '翻牌'}`;
      case 'duel': return `${e.by}号决斗${e.target}${e.held ? '免死' : e.hit ? '成功' : '失败'}`;
      case 'shoot':
      case 'take': return `${e.by}号带走${e.target}`;
      case 'sting': return `${e.seat}号河豚${e.targets.length ? `带走${dots(e.targets)}` : '翻牌'}`;
      case 'venom': return `${e.seat}号河豚翻牌`;
      case 'catRevealed': return `${e.seat}号白猫留场`;
      case 'catLeaves': return `${e.seat}号白猫出局`;
      case 'woundedLeaves': return `${e.seat}号受伤出局`;
      case 'rewind': return `${e.seat}号王子废票`;
      case 'accuse': return `${e.by}号指定${e.target}出局`;
      case 'badgePassed': return e.by === e.target ? `${e.by}号留警徽` : `警徽给${e.target}号`;
      case 'badgeTorn': return '警徽撕掉';
      case 'roar': return e.yes ? '熊咆哮' : '熊没咆哮';
    }
  },
};

const en: Words = {
  seat: (n) => String(n),
  list: '; ',
  votes: { sheriffVote: 'Sheriff vote', exileVote: 'Exile vote', again: 'Second vote' },
  vote: (by, target) => (target === null ? `${by} abstain` : `${by} → ${target}`),
  knife: (by, target) => (target === null ? `${by} nobody` : `${by} → ${target}`),
  knifeEnd: (target) => (target === null ? 'in the end nobody' : `in the end ${target}`),
  followed: (by, target) => `Robot ${by} voted with ${target}`,
  woke: (right, as) => (right === false ? `wrong, not ${as}` : `opened eyes${right ? ', right' : ''}`),
  checked: (seat, result) => `checked ${seat}: ${result}`,
  peeked: (seat, dancing) => `${seat} ${dancing ? 'dancing' : 'not dancing'}`,
  mimicked: (seat, role) => `mimicked ${seat}: ${role}`,
  picked: (role) => `picked ${role}`,
  gifts: { poison: 'a poison', check: 'a check', guard: 'a guard' },
  did: {
    save: (s) => `saved ${s}`,
    poison: (s) => `poisoned ${s}`,
    guard: (s) => `guarded ${s}`,
    charm: (s) => `charmed ${s}`,
    fear: (s) => `blocked ${s}`,
    swap: (s) => `swapped ${s}`,
    dream: (s) => `sleepwalk ${s}`,
    worship: (s) => `idol ${s}`,
    convert: (s) => `turned ${s}`,
    converted: (s) => `${s} joined the wolves`,
    hunt: (s) => `hunted ${s}`,
    bite: (s) => `bit ${s}`,
    knife: (s) => `killed ${s}`,
    extraKnife: (s) => `extra kill ${s}`,
    cloak: () => 'shield up',
    slaughter: () => 'used Slaughter',
    dance: (s) => `danced with ${s}`,
    mask: (s) => `masked ${s}`,
    gift: (s, gift) => `gave ${s} ${gift || 'a gift'}`,
    curse: (s) => `cursed ${s}`,
    bewitch: (s) => `bewitched ${s}`,
    wardByDay: (s) => `day guard ${s}`,
    induce: (s) => `blew up ${s}`,
    eclipse: (s) => `locked ${s}`,
    bounced: (s) => `poison on ${s} bounced back`,
    mirrored: (s) => `bounced off ${s}`,
    mist: (s) => `mist ${s}`,
    ravenJoined: () => 'joined the pack',
    ravenClaw: (s) => `clawed ${s}`,
    revive: (s) => `snake saved ${s}`,
  },
  news(e) {
    switch (e.type) {
      case 'signup': return e.seats.length ? `Running: ${dots(e.seats)}` : 'Nobody runs';
      case 'nightDeaths': return e.seats.length ? `Out at night: ${dots(e.seats)}` : 'Nobody died';
      case 'followed': return `Out too: ${dots(e.seats)}`;
      case 'withdraw': return `${e.seat} withdraws`;
      case 'sheriffElected': return `${e.seat} is sheriff`;
      case 'idiotRevealed': return `${e.seat} is the Idiot, stays`;
      case 'stayed':
      case 'lastStand': return `${e.seat} stays in`;
      case 'standIn': return `${e.seat} is the Scapegoat`;
      case 'disqualified': return `${e.seat} broke a rule, left`;
      case 'badgeTaken': return `Detective ${e.seat} takes the badge`;
      case 'exiled': return `${e.seat} exiled`;
      case 'induced': return `${e.seat} blown up`;
      case 'selfDestruct': return `${e.seat} self-destructs`;
      case 'boomFailed': return `${e.seat} fails to self-destruct`;
      case 'induceFailed': return `${e.seat} not blown up`;
      case 'badgeLost': return 'Badge lost';
      case 'electionPaused': return 'Election goes on tomorrow';
      case 'noLastWords': return 'No last words';
      case 'noExile': return 'Nobody exiled';
      case 'exileHeld': return `${e.seat} protected from exile`;
      case 'cardLost': return `${e.seat} loses a card`;
      case 'revealed': return e.shielded ? `${e.seat} shielded, stays` : `${e.seat} ${name(e.role, 'en')} ${e.dead ? 'out' : 'revealed'}`;
      case 'duel': return `${e.by} duels ${e.target}: ${e.held ? 'protected' : e.hit ? 'won' : 'lost'}`;
      case 'shoot':
      case 'take': return `${e.by} takes ${e.target}`;
      case 'sting': return `Pufferfish ${e.seat}${e.targets.length ? ` takes ${dots(e.targets)}` : ' revealed'}`;
      case 'venom': return `Pufferfish ${e.seat} revealed`;
      case 'catRevealed': return `White Cat ${e.seat} stays`;
      case 'catLeaves': return `White Cat ${e.seat} out`;
      case 'woundedLeaves': return `${e.seat} hurt at night, out`;
      case 'rewind': return `Prince ${e.seat} cancels the vote`;
      case 'accuse': return `${e.by} names ${e.target}, out`;
      case 'badgePassed': return e.by === e.target ? `${e.by} keeps the badge` : `Badge to ${e.target}`;
      case 'badgeTorn': return 'Badge torn up';
      case 'roar': return e.yes ? 'Bear growls' : 'Bear quiet';
    }
  },
};
export const lineTexts: Record<Lang, Words> = { zh, en };

const name = (role: string, lang: Lang) => roles[role]!.name[lang];
const dots = (seats: number[]) => seats.join('.');

/** Whether the site had stopped by then, so that whatever is known of it was written down by the host. */
const byHand = (review: Review, time: 'night' | 'day', n: number): boolean =>
  !!review.manual && (n > review.manual.day || (time === 'night' && n === review.manual.day && !!findBoard(review.board)?.guess));

/** Of use to the server only, or shown elsewhere on the page. */
const HIDDEN = new Set(['nightSettled', 'hands', 'speakingOrder', 'gameOver', 'extraLife', 'wounded', 'maskedStand']);

export function linesOf(review: Review, when: { night: number } | { day: number }, lang: Lang): Line[] {
  const events = review.events.filter((e) => ('night' in when ? e.night === when.night : e.day === when.day) && !HIDDEN.has(e.type));
  return events.filter((e) => !(e.type === 'openEyes' && e.result === true && acted(events, e.by as number)))
    .map((e) => lineOf(e, review, lang));
}
export const lineOf = (e: ReviewEvent, review: Review, lang: Lang): Line => (e.public || e.type === 'note' ? dayLine(e, lang) : nightLine(e, review, lang));

/** Whoever used a skill that night was awake, so a line about waking says nothing new. */
const acted = (events: ReviewEvent[], seat: number) =>
  events.some((e) => (e.type === 'packKnife' ? seat in (e.votes as Votes) : e.type !== 'openEyes' && e.by === seat));

/** The parts of one day, in the order they were played. Some boards begin by day, and end before that night. */
export function partsOf(review: Review, n: number, lang: Lang): { title: string; dark: boolean; lines: Line[] }[] {
  const t = reviewTexts[lang];
  const lines = linesOf(review, { night: n }, lang);
  const title = (time: 'night' | 'day') => t[time](n) + (byHand(review, time, n) ? manualTexts[lang].mark : '');
  const night = { title: title('night'), dark: true, lines: lines.length ? lines : [{ who: '', text: byHand(review, 'night', n) ? manualTexts[lang].unfilled : t.quiet }] };
  const light = linesOf(review, { day: n }, lang);
  const day = light.length ? [{ title: title('day'), dark: false, lines: light }] : [];
  if (!findBoard(review.board)?.guess) return [night, ...day];
  return review.events.some((e) => e.night === n) ? [...day, night] : day;
}

type Votes = Record<string, number | null>;

function nightLine(e: ReviewEvent, review: Review, lang: Lang): Line {
  const t = lineTexts[lang];
  if (e.type === 'packKnife') {
    // The host only writes down whom the wolves attacked.
    if (e.added) return { who: reviewTexts[lang].wolves, text: t.knife('', e.target as number | null).trim(), heading: true };
    const groups = grouped(e.votes as Votes).map(([target, by]) => t.knife(dots(by), target));
    // When the pack disagreed, the votes alone do not say who was attacked.
    const end = groups.length === 1 ? [] : [t.knifeEnd((e.target as number | null) || null)];
    return { who: reviewTexts[lang].wolves, text: [...groups, ...end].join(t.list), heading: true };
  }
  const by = e.by as number;
  const cards = review.players[by - 1]!.roles;
  const text = skill(e, lang, review.board);
  // The roles of everyone are listed above, so the seat is enough where there is no room.
  const full = `${t.seat(by)}${lang === 'en' ? ' ' : ''}${roleNames(cards, lang, review.board)}`;
  const fits = (who: string) => lang === 'en' || [...who, ...text].length <= LINE_MAX;
  return { who: [full, t.seat(by)].find(fits) ?? String(by), text };
}

function skill(e: ReviewEvent, lang: Lang, board: string): string {
  const t = lineTexts[lang];
  const seats = dots((e.targets as number[] | undefined) ?? (e.target ? [e.target as number] : []));
  // The host may not remember what a check showed.
  const found = () => (e.result === undefined ? '' : e.result === 'good' ? reviewTexts[lang].good : e.result === 'wolf' ? reviewTexts[lang].wolf : nameOn(e.result as string, board, lang));
  if (e.type === 'openEyes') return t.woke(e.result as boolean | undefined, stepName(e.choice as string)[lang]);
  if (e.type === 'check') return t.checked(seats, found()).replace(/: $/, '');
  if (e.type === 'peek') return t.peeked(seats, !!e.result);
  if (e.type === 'mimic') return t.mimicked(seats, found()).replace(/: $/, '');
  if (e.type === 'pickCard') return t.picked(nameOn(e.choice as string, board, lang));
  return t.did[e.type]?.(seats, t.gifts[e.choice as string] ?? '') ?? e.type;
}

function dayLine(e: ReviewEvent, lang: Lang): Line {
  const t = lineTexts[lang];
  if (e.type === 'takeOver') return { who: '', text: manualTexts[lang].line };
  if (e.type === 'note') return { who: '', text: e.text as string };
  if (e.type === 'robotFollow') return { who: '', text: t.followed(e.by as number, e.target as number) };
  if (e.type !== 'sheriffVote' && e.type !== 'exileVote') {
    // The Blood Moon's self-destruct reads like any other.
    const event = e.type === 'bloodMoon' ? { ...e, type: 'selfDestruct' } : e;
    return { who: '', text: t.news(event as unknown as News) };
  }
  const text = grouped(e.votes as Votes).map(([target, by]) => t.vote(dots(by), target)).join(t.list);
  return { who: t.votes[e.round === 2 ? 'again' : e.type], text, heading: true };
}
