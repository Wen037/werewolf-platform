import { roles, type Lang, type Text } from '../shared/boards.ts';
import type { PublicEvent, RecordEntry, Stage, VoteNote, VoteRow, WayOut } from '../shared/protocol.ts';
import { stepName, type DayStep } from '../shared/steps.ts';

type Night = Extract<Stage, { kind: 'cards' | 'night' | 'manual' }>;
export type DayStage = Exclude<Stage, Night>;
type StartOrder = Extract<RecordEntry, { order: unknown }>['order'];
interface Heading { title: string; sub: string }

/** The causes that have words of their own. Null when none has. */
function whyBlocked(names: Record<string, string>, causes: string[], join: (list: string[]) => string): string | null {
  const list = causes.flatMap((cause) => names[cause] ?? []);
  return list.length ? join(list) : null;
}

/** The stages of the day by name, for going back to one. */
const talks: Record<Exclude<DayStage['kind'], DayStep>, Text> = {
  campaign: { zh: '竞选发言', en: 'Campaign talk' },
  speech: { zh: '白天发言', en: 'Open talk' },
  exilePk: { zh: '平票发言', en: 'Tie talk' },
  plea: { zh: '重投前发言', en: 'Talk before voting again' },
  lastWords: { zh: '遗言', en: 'Last words' },
  news: { zh: '法官公布', en: 'News' },
  over: { zh: '结束', en: 'Game over' },
};
const stageName = (kind: DayStage['kind'], lang: Lang) => (kind in talks ? talks[kind as keyof typeof talks] : stepName(kind))[lang];

const zh = {
  day: (n: number) => `第 ${n} 天`,
  peek: '按住看身份',
  way: { exile: '放逐', night: '夜间', boom: '自爆', blown: '被引爆', love: '殉情', duel: '决斗', shot: '枪杀', named: '指定', taken: '带走', late: '出局' } as Record<WayOut, string>,
  absent: '离场',
  hurt: '掉一张牌',
  shielded: '被盾',
  sheriff: '警长',
  running: '警上',
  first: '先发言',
  tied: '平票',
  words: '遗言',
  speaks: '发言',
  votedFor: (n: number) => `投 ${n}`,
  abstained: '弃票',
  picked: '已选',
  mark: (n: number) => `标记 ${n} 号`,
  markOnly: '只有你自己看得到，不影响游戏。',
  markHint: '点座位，标记他的身份',
  markGood: '好人',
  markClear: '清除标记',

  turned: '转化',
  turnedYes: '你是转化者，已加入狼人阵营',
  /** After the pick itself. */
  drawn: (did: string) => `你没有选，随机${did}`,
  turnedNo: '你没有被转化',
  turnedLook: '按住看身份，看自己有没有被转化',
  run: '上警',
  notRun: '不上警',
  runAsk: '你要上警吗？',
  withdraw: '退水',
  onStage: '警上的人',
  timerStart: (seconds: number) => `发言计时，点一下开始 ${seconds} 秒`,
  timerMore: (seconds: number) => `发言加 ${seconds} 秒`,
  timerAgain: (left: number) => `发言计时，还有 ${left} 秒，点一下重新开始`,
  record: '公共记录',
  recordEmpty: '还没有公开的消息',
  newer: '有新消息',
  toNewest: '回到最新',
  isYou: '（你）',
  /** Who speaks first, and who decided that. The judge only says the first part. */
  startsWith: ({ first, clockwise, start, dead, still }: StartOrder) => (still ? `继续昨天的竞选，还在警上：${seatsZh(still)}。` : '') + (start === 'random' && dead === undefined ? `随机由 ${first} 号${turnZh(clockwise)}开始发言。` : orderZh({ start, clockwise, dead, order: [first] })),
  tiedTalk: (seats: number[]) => `${eachZh(seats)}平票，再发言一次。`,
  youVoted: (n: number | null) => (n === null ? '你已弃票' : `你已投给 ${n} 号`),
  abstain: '弃票',
  nextStage: '下一阶段',
  nextAsk: '是否进入下一阶段？',
  nextIs: (kind: Stage['kind']) => `下一阶段：${kind === 'night' ? '天黑' : kind === 'speech' ? '白天发言' : stepName(kind).zh}`,
  back: '退回上一步',
  backAsk: (kind: DayStage['kind']) => `退回到「${stageName(kind, 'zh')}」？`,
  backText: '从那一步重新来，之后的结果都不算。大家会在公共记录里看到你退回过。天黑以后就不能退了。',
  wentBack: (kind: DayStage['kind']) => `房主退回到「${stageName(kind, 'zh')}」，从这里重新来。`,
  tips: {
    signup: '想当警长点「上警」，不想点「不上警」',
    signedUp: '选好了，时间到之前可以改',
    vote: '点闪光的头像投票',
    voted: '投好了，时间到之前可以改',
    ranNoVote: '参加竞选的人这次不投票',
    direction: '你是警长，选谁先发言',
    pick: '点闪光的头像，到时间就算',
    sure: '选好了。点「确定」就提前提交',
    withdraw: '不想当警长了，点「退水」',
    skill: '轮流发言。要用技能，点右上角「技能」',
    news: '昨晚的结果，看中间的公共记录',
    myWords: '轮到你说遗言，说完就别再讲话了',
    out: '你已出局，别说话，看着就好',
    orderWait: '等警长选谁先发言',
    talk: '大家说完了，你来点「下一阶段」',
  },
  withdrawAsk: '要退水吗？',
  withdrawAskText: '退水后这次不能再当警长。',
  cannotVote: '这一轮你不投票',
  confirm: '确定',
  wait: '请等待',
  you: '你',
  badgeAsk: '警徽交给谁？',
  badgeTo: '你交给',
  tear: '撕掉警徽',
  noShoot: '不开枪',
  noTake: '不带人',
  voteRecord: '投票记录',
  voteLine: (target: number | null, by: number[]) => (target === null ? `弃票：${by.join('、')} 号` : `${by.join('、')} 号投 ${target} 号`),
  voteExtra: (target: number, n: number) => `${target} 号被诅咒，多 ${n} 票`,
  voteWon: { exileVote: '放逐', sheriffVote: '当选' },
  held: '被守护',
  voteName: (v: Pick<VoteNote, 'type' | 'round'>) => `${v.type === 'sheriffVote' ? '选警长' : '放逐投票'}${v.round === 2 ? '，平票再投' : ''}`,
  voteTitle: (v: VoteNote): string => `第 ${v.day} 天${zh.voteName(v)}${v.undone ? '（作废）' : ''}`,
  blocked: (causes: string[]) => `${whyBlocked({ poison: '被毒', poisonOrDream: '被毒或被梦亡', sealed: '被恐惧', lovesick: '殉情', exposed: '被纯白之女查验', hexed: '被狼巫查验', induced: '被引爆', duel: '被骑士决斗' }, causes, (list) => `你${list.join('、')}`) ?? '这样出局'}，无法发动技能。`,
  take: '你要带走',
  name: '你指定',
  firstWay: (clockwise: boolean, seat: number, dead?: number) => `${sideZh(clockwise, dead)}（${turnZh(clockwise)}），${seat} 号先发言`,
  skill: '技能',
  warding: (n: number) => `今天守着 ${n} 号`,
  knifed: (seats: number[]) => (seats.length ? `昨晚 ${seats.join('、')} 号中刀` : '昨晚没有人中刀'),
  revived: (n: number) => `已救 ${n} 号`,
  calm: '侦探已翻牌，今天不能自爆。',
  skillNone: '现在没有可以用的技能',
  skillNoneText: '每个人都有这个按钮，点了别人也不知道。',
  skills: {
    selfDestruct: { button: '自爆', text: '你马上出局，可以留遗言，然后天黑。' },
    duel: { button: '决斗', text: '翻牌决斗一人。是狼人他出局，是好人你出局。' },
    investigate: { button: '翻牌', text: '你拿到警徽。发言结束后，你必须指定一人出局。' },
    shoot: { button: '开枪', text: '带走一名还在场上的人。' },
    accuse: { button: '指定', text: '他会翻牌出局。' },
    take: { button: '带走', text: '带走一名还在场上的人。' },
    boomTake: { button: '自爆带人', text: '你和他都出局，都有遗言，然后天黑。' },
    induce: { button: '引爆', text: '他马上出局，不公开身份，可以选自己。他能带走一人，然后天黑。' },
    wardByDay: { button: '守护', text: '今天白天他不会出局。大家不知道。' },
    sting: { button: '翻牌', text: '带走今天投过你的所有人。' },
    revive: { button: '法老之蛇', text: '救活昨晚中刀的人。大家不知道。' },
    rewind: { button: '翻牌重投', text: '这次投票作废。你先发言，然后大家重投。' },
  } as Record<string, { button: string; text: string }>,

  won: { good: '好人胜利', wolf: '狼人胜利', fox: '咒狐胜利' } as Record<string, string>,
  wonOther: '第三方胜利',
  ended: '本局已结束',
  yourScore: '你的得分',
  mvp: 'MVP',
  again: '再来一局',
  waitAgain: '等房主再开一局',
  points: {
    win: '胜利', lose: '失败', voteEnemy: '投狼', voteGood: '投好人', skillGood: '技能立功', skillBad: '技能误伤',
    wolfSheriff: '首日警长', charmGood: '带走好人', seerSheriff: '首日警长', seerExiled: '首日被放逐', seerSurvived: '存活',
    followerExiled: '被放逐', followerKnifed: '被刀', wolfCountered: '技能落空',
  } as Record<string, string>,

  heading(s: DayStage): Heading {
    switch (s.kind) {
      case 'signup': return { title: s.dawn ? '天亮了，竞选警长' : '竞选警长', sub: '自己悄悄选。时间到以前，看不到别人选了什么。' };
      case 'campaign': return s.round === 2
        ? { title: `${seatsZh(s.candidates)}平票`, sub: '平票的人再发言，然后再投一次。' }
        : { title: s.resumed ? '继续竞选警长' : '警上发言', sub: '在桌上轮流说。警上的人可以退水。' };
      case 'lastCall': return { title: '退水自爆环节', sub: '警上的人可以退水，狼人可以自爆。' };
      case 'sheriffVote': return { title: s.round === 1 ? '选谁当警长？' : '平票，再选一次警长', sub: s.round === 1 ? '警下的人投票。退水的人第一轮不能投。' : '只能投平票的人，他们自己不能投。' };
      case 'news': return { title: s.dawn ? '天亮了' : '法官公布', sub: '' };
      case 'exit': return s.asks === false ? { title: '警长移交警徽', sub: `${s.badge} 号警长选一人，${s.keeps ? '也可以留给自己' : '或者撕掉'}。` } : { title: `${s.named ? `${s.named} 号` : ''}是否发动技能？`, sub: '不管有没有人发动，都会等同样长的时间。' };
      case 'direction': return { title: `${s.sheriff} 号警长选发言顺序`, sub: `${s.dead === undefined ? '' : `从昨晚出局的 ${s.dead} 号旁边开始。`}${sideZh(true, s.dead)} ${s.first.clockwise} 号先发言，${sideZh(false, s.dead)} ${s.first.counter} 号先发言，警长最后。不选就随机。` };
      case 'speech': return { title: '白天发言', sub: `${s.late ? '发言后公布昨夜。' : ''}${arrows(s.order)}` };
      case 'rescue': return { title: '公布昨夜前，要用技能吗？', sub: `${s.broke ? brokeZh(s.broke) : ''}不管有没有人发动，都会等同样长的时间。` };
      case 'revote': return { title: '要重投吗？', sub: '不管有没有人发动，都会等同样长的时间。' };
      case 'plea': return { title: `请 ${s.seat} 号发言`, sub: '说完重投。现在不能自爆。' };
      case 'verdict': return { title: `${s.seat} 号侦探指定一人`, sub: '今天不投票，由侦探指定一人出局。超时算违规。' };
      case 'exileVote': return { title: s.round === 1 ? '放逐投票' : '平票，再投一次', sub: s.round === 1 ? '投完前别人看不到你的票。可以投自己。' : '只能投平票的人，他们自己不能投。' };
      case 'exilePk': return { title: `${seatsZh(s.tied)}平票`, sub: `平票的人再发言，然后其他人再投一次。${s.silent ? `${s.silent} 号机器人不发言。` : ''}` };
      case 'dusk': return { title: '天黑前，要用技能吗？', sub: '不管有没有人发动，都会等同样长的时间。' };
      case 'lastWords': return { title: `请 ${seatsZh(s.seats)}发表遗言`, sub: s.seats.length > 1 ? '一个一个说。' : '' };
      case 'over': return { title: zh.won[s.winner] ?? zh.wonOther, sub: `第 ${s.day} 天。${(s.events ?? []).map(zh.news).join('')}` };
    }
  },
  /** Said out loud, so only what the table needs to go on. Phones and the big screen show the rest. */
  say(s: DayStage): string {
    switch (s.kind) {
      case 'signup': return `${s.dawn ? '天亮了，' : ''}${s.turns ? '请看手机。' : ''}要上警的请点。`;
      case 'campaign':
        if (s.withdrawn.length) return `${s.withdrawn.at(-1)} 号退水。`;
        if (s.round === 2) return tiedZh(s.candidates);
        return `${s.resumed ? `${s.dawn ? '天亮了，' : ''}继续竞选。` : ''}${firstZh(s)}`;
      case 'sheriffVote': return s.round === 1 ? '请警下投票。' : '请再投票。';
      case 'lastCall': return '退水自爆环节。';
      case 'news': return dawnZh(s) + s.events.map(zh.newsSaid).join('');
      case 'exit': return `${s.asks === false ? '' : `${s.named ? `${s.named} 号` : ''}是否发动技能？`}${s.badge === null ? '' : `${s.badge} 号请移交警徽。`}`;
      case 'direction': return `${morningZh(s)}请警长选发言顺序。`;
      case 'rescue': return `${s.broke ? saidBrokeZh(s.broke) : ''}是否发动技能？`;
      case 'revote': return '要重投吗？';
      case 'plea': return `请 ${s.seat} 号发言。`;
      case 'speech': return s.start === 'again' ? '请继续发言。' : `${morningZh(s)}${firstZh(s)}`;
      case 'verdict': return `请 ${s.seat} 号指定一人出局。`;
      case 'exileVote': return s.round === 1 ? '请投票。' : '请再投票。';
      case 'exilePk': return tiedZh(s.tied);
      case 'dusk': return '天黑前，要用技能吗？';
      case 'lastWords': return `请 ${seatsZh(s.seats)}发表遗言。`;
      case 'over': return `${dawnZh({ dawn: !!s.dawn })}${(s.events ?? []).map(zh.newsSaid).join('')}游戏结束，${zh.won[s.winner] ?? zh.wonOther}。`;
    }
  },
  /** On a phone the list of who voted for whom is right below, so the totals are left out. */
  newsShown: (e: PublicEvent): string => ('votes' in e && e.rows.length ? (tiedAgain(e) ? '再次平票。' : '') : zh.news(e)),
  /** Votes are only shown: the judge goes on with who is out or elected, or who tied. */
  newsSaid(e: PublicEvent): string {
    switch (e.type) {
      case 'sheriffVote':
      case 'exileVote': return zh.newsShown(e);
      case 'signup': return e.seats.length ? '' : zh.news(e);
      case 'nightDeaths': return e.seats.length ? `昨晚 ${seatsZh(e.seats)}出局。` : '昨晚平安夜。';
      case 'idiotRevealed': return `${e.seat} 号是白痴，留在场上。`;
      case 'standIn': return `${e.seat} 号是替罪羊。`;
      case 'disqualified': return `${e.seat} 号违规离场。`;
      case 'badgeTaken': return `${e.seat} 号拿到警徽，今天不投票。`;
      case 'exiled': return `${e.seat} 号被放逐。`;
      case 'selfDestruct': return `${e.seat} 号自爆。`;
      case 'badgeLost': return '警徽流失。';
      case 'noExile': return '无人出局。';
      case 'exileHeld': return `${e.seat} 号留在场上。无人出局。`;
      case 'cardLost': return `${e.seat} 号掉了一张牌。`;
      case 'woundedLeaves': return `${e.seat} 号受伤，现在出局。`;
      case 'duel': return `${e.by} 号决斗 ${e.target} 号。${e.held ? `${e.target} 号是${e.hit ? '狼人' : '好人'}。` : e.hit ? `${e.target} 号是狼人，出局。` : `${e.target} 号是好人，${e.by} 号出局。`}`;
      default: return zh.news(e);
    }
  },
  news(e: PublicEvent): string {
    switch (e.type) {
      case 'signup': return e.seats.length ? `${seatsZh(e.seats)}上警。` : '没有人上警。';
      case 'nightDeaths': return e.seats.length ? `昨晚 ${seatsZh(e.seats)}玩家出局。` : `昨晚是平安夜${e.inRow ? `，连续第${'零一二三'[e.inRow]}个` : ''}。`;
      case 'followed': return `${seatsZh(e.seats)}跟着出局。`;
      case 'withdraw': return `${e.seat} 号退水。`;
      case 'sheriffElected': return `${e.seat} 号当选警长。`;
      case 'idiotRevealed': return `${e.seat} 号翻牌，是白痴，留在场上，之后不能投票。`;
      case 'stayed':
      case 'lastStand': return `${e.seat} 号留在场上。`;
      case 'standIn': return `又平票了，${e.seat} 号是替罪羊。`;
      case 'disqualified': return `${e.seat} 号违规离场，角色还算活着。`;
      case 'badgeTaken': return `${e.seat} 号拿到警徽。今天不投票，发言结束后由侦探指定一人出局。`;
      case 'exiled': return `${e.seat} 号被放逐出局。`;
      case 'induced': return `${e.seat} 号被引爆，今天的发言和投票结束。`;
      case 'selfDestruct': return `${e.seat} 号自爆，今天的发言和投票结束。`;
      case 'badgeLost': return '警徽流失，这局没有警长。';
      case 'electionPaused': return '竞选明天继续。';
      case 'noLastWords': return '没有遗言。';
      case 'noExile': return '今天没有人出局。';
      case 'exileHeld': return `${e.seat} 号被守护，免疫放逐。平安日。`;
      case 'sheriffVote':
      case 'exileVote': return e.rows.length ? `${e.rows.filter((r) => r.voters.length).map((r) => `${seatsZh(r.voters)}投给 ${r.target} 号。`).join('')}${tiedAgain(e) ? '再次平票。' : ''}` : '所有人弃票。';
      case 'cardLost': return `${e.seat} 号第一张身份阵亡，使用第二身份。`;
      case 'revealed': return e.shielded ? `${e.seat} 号翻牌为${roles[e.role]!.name.zh}（顶盾）。平安日。` : e.dead ? `${e.seat} 号翻牌为${roles[e.role]!.name.zh}，死亡。` : `${e.seat} 号翻牌，是${roles[e.role]!.name.zh}。`;
      case 'duel': return `${e.by} 号是骑士，决斗 ${e.target} 号。${e.held ? `${e.target} 号是${e.hit ? '狼人' : '好人'}。` : e.hit ? `${e.target} 号是狼人，出局。今天不投票。` : `${e.target} 号是好人，${e.by} 号出局。`}`;
      case 'shoot':
      case 'take': return `${e.by} 号带走了 ${e.target} 号。`;
      case 'boomFailed': return `${e.seat} 号自爆失败。`;
      case 'induceFailed': return `引爆 ${e.seat} 号失败。`;
      case 'sting': return `${e.seat} 号翻牌，是${roles['pufferfish']!.name.zh}。${e.targets.length ? `${seatsZh(e.targets)}跟着出局。` : ''}`;
      case 'venom': return `${e.seat} 号翻牌，是${roles['pufferfish']!.name.zh}。`;
      case 'catRevealed': return `${e.seat} 号翻牌，是${roles['whiteCat']!.name.zh}。${e.seat} 号留在场上。`;
      case 'catLeaves': return `${e.seat} 号白猫出局。`;
      case 'woundedLeaves': return `${e.seat} 号昨晚受伤，现在出局。`;
      case 'rewind': return `${e.seat} 号翻牌，是${roles['sequencePrince']!.name.zh}。这次投票作废。`;
      case 'accuse': return `${e.by} 号指定 ${e.target} 号出局。`;
      case 'badgePassed': return e.by === e.target ? `${e.by} 号留着警徽。` : `警徽交给 ${e.target} 号。`;
      case 'roar': return e.yes ? '熊咆哮了。' : '熊没有咆哮。';
      case 'badgeTorn': return '警徽撕掉了。';
      case 'gameOver': return `游戏结束，${zh.won[e.winner] ?? zh.wonOther}。`;
    }
  },
};
const turnZh = (clockwise: boolean) => (clockwise ? '顺时针' : '逆时针');
const dawnZh = (s: { dawn: boolean }) => (s.dawn ? '天亮了，请睁眼。' : '');
/** On a day that begins without the news of the night, so that nobody waits for it. */
const morningZh = (s: { dawn?: true; late?: true }) => `${dawnZh({ dawn: !!s.dawn })}${s.late ? '发言后公布昨夜。' : ''}`;
const brokeZh = (b: { seat: number; duel?: number }) => (b.duel === undefined ? `${b.seat} 号自爆。` : `${b.seat} 号是骑士，决斗 ${b.duel} 号。`);
const saidBrokeZh = (b: { seat: number; duel?: number }) => (b.duel === undefined ? brokeZh(b) : `${b.seat} 号决斗 ${b.duel} 号。`);
type Speech = Extract<DayStage, { kind: 'speech' }>;
/** Left is clockwise. `dead`: next to this player, who left last night, and not next to the sheriff. */
const sideZh = (clockwise: boolean, dead?: number) => `${dead === undefined ? '警' : '死'}${clockwise ? '左' : '右'}`;
/** Who decided on which side of somebody the talk starts. Written in the public record. */
const whoZh = { chosen: '警长选择', silent: '警长未选择，随机', absent: '警长已离场，随机', random: '没有警长，随机' };
const orderZh = ({ start, clockwise, order, dead }: Pick<Speech, 'start' | 'clockwise' | 'order' | 'dead'>) => (start in whoZh ? `${whoZh[start as keyof typeof whoZh]}${sideZh(clockwise, dead)}，${turnZh(clockwise)} ${order[0]} 号开始发言。` : '');
/** A tie in the second vote settles the matter: nobody is chosen. */
const tiedAgain = (e: { round: 1 | 2; rows: VoteRow[] }) => {
  const top = Math.max(...e.rows.map((r) => r.score));
  return e.round === 2 && e.rows.filter((r) => r.score === top).length > 1;
};
const seatsZh = (list: number[]) => `${list.join('、')} 号`;
const eachZh = (list: number[]) => list.map((x) => `${x} 号`).join('、');
const firstZh = ({ order, clockwise }: Pick<Speech, 'order' | 'clockwise'>) => `${order[0]} 号先发言，${turnZh(clockwise)}。`;
const tiedZh = (list: number[]) => `${seatsZh(list)}平票，请再发言。`;
const arrows = (order: number[]) => order.join(' → ');

const seatsEn = (list: number[]) => `${list.length > 1 ? 'Seats' : 'Seat'} ${list.join(', ')}`;
const way = (clockwise: boolean) => (clockwise ? 'clockwise' : 'counterclockwise');
const dawnEn = (s: { dawn: boolean }) => (s.dawn ? 'Daybreak. Open your eyes. ' : '');
const morningEn = (s: { dawn?: true; late?: true }) => `${dawnEn({ dawn: !!s.dawn })}${s.late ? 'Last night is announced after the talk. ' : ''}`;
const brokeEn = (b: { seat: number; duel?: number }) => (b.duel === undefined ? `Seat ${b.seat} self-destructs.` : `Seat ${b.seat} is the Knight and duels seat ${b.duel}.`);
const saidBrokeEn = (b: { seat: number; duel?: number }) => (b.duel === undefined ? brokeEn(b) : `Seat ${b.seat} duels seat ${b.duel}.`);
const sideEn = (clockwise: boolean, dead?: number) => `${clockwise ? 'Left' : 'Right'} of ${dead === undefined ? 'the sheriff' : `seat ${dead}`}`;
const whoEn: typeof whoZh = { chosen: 'The sheriff chose.', silent: 'The sheriff did not choose. Drawn at random.', absent: 'The sheriff has left. Drawn at random.', random: 'No sheriff. Drawn at random.' };
const orderEn = ({ start, clockwise, order, dead }: Pick<Speech, 'start' | 'clockwise' | 'order' | 'dead'>) => (start in whoEn ? `${whoEn[start as keyof typeof whoEn]} ${sideEn(clockwise, dead)}, ${way(clockwise)}: seat ${order[0]} speaks first.` : '');
const firstEn = ({ order, clockwise }: Pick<Speech, 'order' | 'clockwise'>) => `Seat ${order[0]} speaks first, ${way(clockwise)}.`;
const tiedEn = (list: number[]) => `${seatsEn(list)} tie. Speak again.`;
const en: typeof zh = {
  day: (n) => `Day ${n}`,
  peek: 'Hold for role',
  way: { exile: 'Exiled', night: 'Night', boom: 'Boom', blown: 'Blown up', love: 'Love', duel: 'Duel', shot: 'Shot', named: 'Named', taken: 'Taken', late: 'Out' },
  absent: 'Left',
  hurt: 'Card lost',
  shielded: 'Shielded',
  sheriff: 'Sheriff',
  running: 'Runs',
  first: 'First',
  tied: 'Tied',
  words: 'Speaks',
  speaks: 'Speaks',
  votedFor: (n) => `→ ${n}`,
  abstained: 'None',
  picked: 'Picked',
  mark: (n) => `Mark seat ${n}`,
  markOnly: 'Only you see this. It does not change the game.',
  markHint: 'Tap a seat to mark a role',
  markGood: 'Good',
  markClear: 'Clear the mark',

  turned: 'Turned',
  turnedYes: 'You were turned. You are on the wolf side now',
  drawn: (did) => `You did not choose. Drawn at random: ${did}`,
  turnedNo: 'You were not turned',
  turnedLook: 'Hold for role to see whether you were turned',
  run: 'Run',
  notRun: 'Do not run',
  runAsk: 'Run for sheriff?',
  withdraw: 'Withdraw',
  onStage: 'Running',
  timerStart: (seconds) => `Talk timer: tap to start ${seconds} seconds`,
  timerMore: (seconds) => `${seconds} more seconds to talk`,
  timerAgain: (left) => `Talk timer: ${left} seconds left, tap to start again`,
  record: 'Public record',
  recordEmpty: 'Nothing announced yet',
  newer: 'New',
  toNewest: 'Newest',
  isYou: ' (you)',
  startsWith: ({ first, clockwise, start, dead, still }) => (still ? `Yesterday’s election continues. Still running: ${seatsEn(still).toLowerCase()}. ` : '') + (start === 'random' && dead === undefined ? `Drawn at random: seat ${first} speaks first, ${way(clockwise)}.` : orderEn({ start, clockwise, dead, order: [first] })),
  tiedTalk: (seats) => `${seatsEn(seats)} tied and speak again.`,
  youVoted: (n) => (n === null ? 'You abstain' : `You voted for seat ${n}`),
  abstain: 'Abstain',
  nextStage: 'Next stage',
  nextAsk: 'Go to the next stage?',
  nextIs: (kind) => `Next: ${kind === 'night' ? 'Night falls' : kind === 'speech' ? 'Open talk' : stepName(kind).en}`,
  back: 'Go back a step',
  backAsk: (kind) => `Go back to “${stageName(kind, 'en')}”?`,
  backText: 'It starts again from there, and nothing after it counts. The public record will show that you went back. Not possible once night has fallen.',
  wentBack: (kind) => `The host went back to “${stageName(kind, 'en')}”. It starts again from there.`,
  tips: {
    signup: 'Want to be sheriff? Tap Run',
    signedUp: 'Done. You can change it until time is up',
    vote: 'Tap a glowing player to vote',
    voted: 'Done. You can change it until time is up',
    ranNoVote: 'Whoever ran for sheriff does not vote now',
    direction: 'You are the sheriff: who speaks first?',
    pick: 'Tap a glowing player. It counts at the end',
    sure: 'Done. Tap Confirm to send it now',
    withdraw: 'Changed your mind? Tap Withdraw',
    skill: 'Take turns to talk. Skills are at the top',
    news: 'See the record for what happened at night',
    myWords: 'Your last words. After them, no more talking',
    out: 'You are out: watch, but do not talk',
    orderWait: 'The sheriff picks who speaks first',
    talk: 'When the talk is over, tap Next stage',
  },
  withdrawAsk: 'Withdraw?',
  withdrawAskText: 'You cannot become sheriff in this election afterwards.',
  cannotVote: 'You do not vote this round',
  confirm: 'Confirm',
  wait: 'Please wait',
  you: 'You',
  badgeAsk: 'Who gets the badge?',
  badgeTo: 'The badge goes to',
  tear: 'Tear up the badge',
  noShoot: 'Do not shoot',
  noTake: 'Take nobody',
  voteRecord: 'Votes so far',
  voteLine: (target, by) => (target === null ? `Abstained: ${by.join(', ')}` : `${by.join(', ')} for seat ${target}`),
  voteExtra: (target, n) => `Seat ${target} is cursed: ${n} more`,
  voteWon: { exileVote: 'Exile', sheriffVote: 'Elected' },
  held: 'Protected',
  voteName: (v) => `${v.type === 'sheriffVote' ? 'Sheriff' : 'Exile'} vote${v.round === 2 ? ', after a tie' : ''}`,
  voteTitle: (v) => `Day ${v.day}: ${en.voteName(v)}${v.undone ? ' (undone)' : ''}`,
  blocked: (causes) => {
    const why = whyBlocked({ poison: 'were poisoned', poisonOrDream: 'were poisoned or lost to a dream', sealed: 'were blocked by the Nightmare', lovesick: 'left for love', exposed: 'were checked by the Pure Lady', hexed: 'were checked by the Wolf Witch', induced: 'were made to self-destruct', duel: 'lost to the Knight in a duel' }, causes, (list) => list.join(' and '));
    return why ? `You ${why}, so you cannot use your skill.` : 'You cannot use your skill when you leave this way.';
  },
  take: 'You shoot',
  name: 'You name',
  firstWay: (clockwise, seat, dead) => `${sideEn(clockwise, dead)}: seat ${seat} first, ${way(clockwise)}`,
  skill: 'Skill',
  warding: (n) => `Today you protect seat ${n}`,
  knifed: (seats) => (seats.length ? `Attacked last night: ${seatsEn(seats).toLowerCase()}` : 'Nobody was attacked last night'),
  revived: (n) => `You saved seat ${n}`,
  calm: 'The Detective has revealed. Nobody can self-destruct today.',
  skillNone: 'No skill to use now',
  skillNoneText: 'Everyone has this button, so opening it tells nobody anything.',
  skills: {
    selfDestruct: { button: 'Self-destruct', text: 'You leave at once, and may leave last words. Then night falls.' },
    duel: { button: 'Duel', text: 'Reveal and duel one player. A wolf leaves. If good, you leave.' },
    investigate: { button: 'Reveal', text: 'You take the badge. After the talk you must name one player to leave.' },
    shoot: { button: 'Shoot', text: 'Take one player who is still in.' },
    accuse: { button: 'Name', text: 'That player reveals and leaves.' },
    take: { button: 'Take', text: 'Take one player who is still in.' },
    boomTake: { button: 'Take one along', text: 'You both leave, with last words. Then night falls.' },
    induce: { button: 'Blow up', text: 'That player leaves without revealing, and may take one along. It may be you. Then night falls.' },
    wardByDay: { button: 'Protect', text: 'Nothing can send that player away today. Nobody is told.' },
    sting: { button: 'Reveal', text: 'Take along everyone who voted for you today.' },
    revive: { button: 'Snake', text: 'Save the player attacked last night. Nobody is told.' },
    rewind: { button: 'Undo the vote', text: 'You reveal. You speak first, then everyone votes again.' },
  },

  won: { good: 'The good side wins', wolf: 'The wolves win', fox: 'The Cursed Fox wins' },
  wonOther: 'The third side wins',
  ended: 'Game over',
  yourScore: 'Your score',
  mvp: 'MVP',
  again: 'Play again',
  waitAgain: 'Waiting for the host',
  points: {
    win: 'Won', lose: 'Lost', voteEnemy: 'Wolf voted out', voteGood: 'Good voted out', skillGood: 'Skill helped', skillBad: 'Skill hurt',
    wolfSheriff: 'Day 1 sheriff', charmGood: 'Took a good player', seerSheriff: 'Day 1 sheriff', seerExiled: 'Exiled day 1', seerSurvived: 'Survived',
    followerExiled: 'Exiled', followerKnifed: 'Killed', wolfCountered: 'Skill unused',
  },

  heading(s) {
    switch (s.kind) {
      case 'signup': return { title: 'Who runs for sheriff?', sub: 'Choose in secret. Nobody sees it until time is up.' };
      case 'campaign': return s.round === 2
        ? { title: `${seatsEn(s.candidates)} tied`, sub: 'They speak again, then the others vote again.' }
        : { title: s.resumed ? 'The election continues' : 'Candidates speak', sub: 'Take turns at the table. Candidates may withdraw.' };
      case 'lastCall': return { title: 'Withdraw or self-destruct', sub: 'Candidates may withdraw. Wolves may self-destruct.' };
      case 'sheriffVote': return { title: s.round === 1 ? 'Who becomes sheriff?' : 'Tied. Vote for sheriff again', sub: s.round === 1 ? 'Players who are not running vote. Those who withdrew skip round 1.' : 'Only the tied players can be chosen, and they do not vote.' };
      case 'news': return { title: s.dawn ? 'Daybreak' : 'The judge announces', sub: '' };
      case 'exit': return s.asks === false ? { title: 'Pass on the badge', sub: `Sheriff ${s.badge}, pick a player or ${s.keeps ? 'keep it' : 'tear it up'}.` } : { title: s.named ? `Seat ${s.named}: use a skill?` : 'Use a skill?', sub: 'It always takes the same time, used or not.' };
      case 'direction': return { title: `Sheriff ${s.sheriff} picks the order`, sub: `${sideEn(true, s.dead)}: seat ${s.first.clockwise} starts. ${sideEn(false, s.dead)}: seat ${s.first.counter}. The sheriff speaks last. No pick means random.` };
      case 'speech': return { title: 'Open talk', sub: `${s.late ? 'Last night is announced after the talk. ' : ''}${arrows(s.order)}` };
      case 'rescue': return { title: 'Before last night is announced: use a skill?', sub: `${s.broke ? `${brokeEn(s.broke)} ` : ''}It always takes the same time, used or not.` };
      case 'revote': return { title: 'Vote again?', sub: 'It always takes the same time, used or not.' };
      case 'plea': return { title: `Seat ${s.seat} speaks`, sub: 'Then everyone votes again. No self-destruct now.' };
      case 'verdict': return { title: `Detective ${s.seat} names a player`, sub: 'No vote today. The Detective removes one player. Running out of time is a foul.' };
      case 'exileVote': return { title: s.round === 1 ? 'Exile vote' : 'Tied. Vote again', sub: s.round === 1 ? 'Votes stay hidden until all are in. You may vote for yourself.' : 'Only the tied players can be chosen, and they do not vote.' };
      case 'exilePk': return { title: `${seatsEn(s.tied)} tied`, sub: `They speak again, then the others vote again.${s.silent ? ` The robot, seat ${s.silent}, does not talk.` : ''}` };
      case 'dusk': return { title: 'Before nightfall: use a skill?', sub: 'It always takes the same time, used or not.' };
      case 'lastWords': return { title: `Last words: ${seatsEn(s.seats).toLowerCase()}`, sub: s.seats.length > 1 ? 'One at a time.' : '' };
      case 'over': return { title: en.won[s.winner] ?? en.wonOther, sub: [`Day ${s.day}.`, ...(s.events ?? []).map(en.news)].join(' ') };
    }
  },
  say(s) {
    switch (s.kind) {
      case 'signup': return `${s.dawn ? 'Daybreak. ' : ''}${s.turns ? 'Look at your phone. ' : ''}To run for sheriff, tap Run.`;
      case 'campaign':
        if (s.withdrawn.length) return `Seat ${s.withdrawn.at(-1)} withdraws.`;
        if (s.round === 2) return tiedEn(s.candidates);
        return `${s.resumed ? `${s.dawn ? 'Daybreak. ' : ''}The election continues. ` : ''}${firstEn(s)}`;
      case 'sheriffVote': return s.round === 1 ? 'If you did not run, vote now.' : 'Vote again.';
      case 'lastCall': return 'Withdraw or self-destruct now.';
      case 'news': return dawnEn(s) + s.events.map(en.newsSaid).filter(Boolean).join(' ');
      case 'exit': return [s.asks === false ? '' : s.named ? `Seat ${s.named}, use a skill?` : 'Use a skill?', s.badge === null ? '' : `Seat ${s.badge}, pass the badge.`].filter(Boolean).join(' ');
      case 'direction': return `${morningEn(s)}Sheriff, choose the order.`;
      case 'rescue': return `${s.broke ? `${saidBrokeEn(s.broke)} ` : ''}Use a skill?`;
      case 'revote': return 'Vote again?';
      case 'plea': return `Seat ${s.seat}, please speak.`;
      case 'speech': return s.start === 'again' ? 'Please go on talking.' : `${morningEn(s)}${firstEn(s)}`;
      case 'verdict': return `Seat ${s.seat}, name one player to remove.`;
      case 'exileVote': return s.round === 1 ? 'Vote now.' : 'Vote again.';
      case 'exilePk': return tiedEn(s.tied);
      case 'dusk': return 'Before nightfall, use a skill?';
      case 'lastWords': return `${seatsEn(s.seats)}, last words please.`;
      case 'over': return `${dawnEn({ dawn: !!s.dawn })}${(s.events ?? []).map((e) => `${en.newsSaid(e)} `).join('')}The game is over. ${en.won[s.winner] ?? en.wonOther}.`;
    }
  },
  newsShown: (e) => ('votes' in e && e.rows.length ? (tiedAgain(e) ? 'Tied again.' : '') : en.news(e)),
  newsSaid(e) {
    switch (e.type) {
      case 'sheriffVote':
      case 'exileVote': return en.newsShown(e);
      case 'signup': return e.seats.length ? '' : en.news(e);
      case 'idiotRevealed': return `Seat ${e.seat} is the Idiot and stays in.`;
      case 'standIn': return `Seat ${e.seat} is the Scapegoat.`;
      case 'disqualified': return `Seat ${e.seat} leaves for breaking a rule.`;
      case 'badgeTaken': return `Seat ${e.seat} takes the badge. No vote today.`;
      case 'selfDestruct': return `Seat ${e.seat} self-destructs.`;
      case 'badgeLost': return 'The badge is lost.';
      case 'exileHeld': return `Seat ${e.seat} stays in. Nobody is out today.`;
      case 'cardLost': return `Seat ${e.seat} loses a card.`;
      case 'duel': return `Seat ${e.by} duels seat ${e.target}. ${e.held ? `Seat ${e.target} is ${e.hit ? 'a wolf' : 'good'}.` : e.hit ? `Seat ${e.target} is a wolf and is out.` : `Seat ${e.target} is good, so seat ${e.by} is out.`}`;
      default: return en.news(e);
    }
  },
  news(e) {
    switch (e.type) {
      case 'signup': return e.seats.length ? `${seatsEn(e.seats)} running for sheriff.` : 'Nobody runs for sheriff.';
      case 'nightDeaths': return e.seats.length ? `Out last night: ${seatsEn(e.seats).toLowerCase()}.` : `Nobody died last night${e.inRow ? `, the ${['', 'first', 'second', 'third'][e.inRow]} quiet night in a row` : ''}.`;
      case 'followed': return `Leaving too: ${seatsEn(e.seats).toLowerCase()}.`;
      case 'withdraw': return `Seat ${e.seat} withdraws.`;
      case 'sheriffElected': return `Seat ${e.seat} is the sheriff.`;
      case 'idiotRevealed': return `Seat ${e.seat} reveals the Idiot, stays in, and can no longer vote.`;
      case 'stayed':
      case 'lastStand': return `Seat ${e.seat} stays in.`;
      case 'standIn': return `Tied again. Seat ${e.seat} is the Scapegoat.`;
      case 'disqualified': return `Seat ${e.seat} leaves for breaking a rule. The role stays alive.`;
      case 'badgeTaken': return `Seat ${e.seat} takes the badge. No vote today. After the talk, the Detective names one player to remove.`;
      case 'exiled': return `Seat ${e.seat} is exiled.`;
      case 'induced': return `Seat ${e.seat} is blown up. Talk and voting are over for today.`;
      case 'selfDestruct': return `Seat ${e.seat} self-destructs. Talk and voting are over for today.`;
      case 'badgeLost': return 'The badge is lost. There is no sheriff this game.';
      case 'electionPaused': return 'The election continues tomorrow.';
      case 'noLastWords': return 'There are no last words.';
      case 'noExile': return 'Nobody is out today.';
      case 'exileHeld': return `Seat ${e.seat} is protected and cannot be exiled. Nobody is out today.`;
      case 'sheriffVote':
      case 'exileVote': return e.rows.length ? `${e.rows.filter((r) => r.voters.length).map((r) => `${seatsEn(r.voters)} ${r.voters.length > 1 ? 'vote' : 'votes'} for seat ${r.target}.`).join(' ')}${tiedAgain(e) ? ' Tied again.' : ''}` : 'Everyone abstained.';
      case 'cardLost': return `Seat ${e.seat} loses the first role and now plays the second.`;
      case 'revealed': return e.shielded ? `Seat ${e.seat} reveals: ${roles[e.role]!.name.en} (shielded). Nobody is out today.` : e.dead ? `Seat ${e.seat} reveals: ${roles[e.role]!.name.en}. That player is out.` : `Seat ${e.seat} reveals: ${roles[e.role]!.name.en}.`;
      case 'duel': return `Seat ${e.by} is the Knight and duels seat ${e.target}. ${e.held ? `Seat ${e.target} is ${e.hit ? 'a wolf' : 'good'}.` : e.hit ? `Seat ${e.target} is a wolf and is out. No vote today.` : `Seat ${e.target} is good, so seat ${e.by} is out.`}`;
      case 'shoot':
      case 'take': return `Seat ${e.by} takes seat ${e.target} along.`;
      case 'boomFailed': return `Seat ${e.seat} fails to self-destruct.`;
      case 'induceFailed': return `Seat ${e.seat} is not blown up.`;
      case 'sting': return `Seat ${e.seat} reveals: ${roles['pufferfish']!.name.en}.${e.targets.length ? ` Leaving too: ${seatsEn(e.targets).toLowerCase()}.` : ''}`;
      case 'venom': return `Seat ${e.seat} reveals: ${roles['pufferfish']!.name.en}.`;
      case 'catRevealed': return `Seat ${e.seat} reveals: ${roles['whiteCat']!.name.en}. Seat ${e.seat} stays in.`;
      case 'catLeaves': return `Seat ${e.seat}, the White Cat, is out.`;
      case 'woundedLeaves': return `Seat ${e.seat} was hurt last night, and is out now.`;
      case 'roar': return e.yes ? 'The Bear growls.' : 'The Bear does not growl.';
      case 'rewind': return `Seat ${e.seat} reveals: ${roles['sequencePrince']!.name.en}. That vote does not count.`;
      case 'accuse': return `Seat ${e.by} names seat ${e.target}, who leaves.`;
      case 'badgePassed': return e.by === e.target ? `Seat ${e.by} keeps the badge.` : `The badge goes to seat ${e.target}.`;
      case 'badgeTorn': return 'The badge is torn up.';
      case 'gameOver': return `Game over. ${en.won[e.winner] ?? en.wonOther}.`;
    }
  },
};

export const dayTexts: Record<Lang, typeof zh> = { zh, en };
export type DayText = typeof zh;
