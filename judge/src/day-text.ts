import { roles, type Lang } from '../shared/boards.ts';
import type { PublicEvent, Stage, WayOut } from '../shared/protocol.ts';

type Night = Extract<Stage, { kind: 'cards' | 'night' }>;
export type DayStage = Exclude<Stage, Night>;
interface Heading { title: string; sub: string }

const zh = {
  day: (n: number) => `第 ${n} 天`,
  peek: '按住看身份',
  way: { exile: '放逐', night: '夜间', boom: '自爆', love: '殉情', duel: '决斗', shot: '枪杀', named: '指定' } as Record<WayOut, string>,
  absent: '离场',
  hurt: '掉一张牌',
  sheriff: '警长',
  running: '警上',
  first: '先发言',
  tied: '平票',
  words: '遗言',
  votedFor: (n: number) => `投 ${n}`,
  abstained: '弃票',
  picked: '已选',

  turnCheck: '按住看结果',
  turnedYes: '你被转化了',
  turnedYesText: '你现在是狼人阵营，跟着狼人一起赢。',
  turnedNo: '你没有被转化',
  turnedNoText: '你的阵营没有变。',
  run: '上警',
  notRun: '不上警',
  runAsk: '你要上警吗？',
  runDone: '已选好，等其他人',
  withdraw: '退水',
  onStage: '警上的人',
  firstThen: (clockwise: boolean) => `先发言，然后${clockwise ? '号码往上' : '号码往下'}`,
  youVote: '你投给',
  abstain: '弃票',
  confirmVote: '确认投票',
  pickThenConfirm: '先点一个号码，再确认',
  endTalkAsk: '大家都说完了吗？',
  withdrawAsk: '要退水吗？',
  withdrawAskText: '退水后这次不能再当警长。',
  voted: '已投票，等其他人',
  cannotVote: '这一轮你不投票',
  confirm: '确定',
  wait: '请等待',
  you: '你',
  badgeAsk: '警徽交给谁？',
  badgeAskText: '选一名还在场上的人，也可以撕掉。超时算撕掉。',
  badgeTo: '你交给',
  tear: '撕掉警徽',
  noShoot: '不开枪',
  blockedTitle: '不能发动技能',
  blocked: { poison: '你被毒了', sealed: '你被恐惧了', lovesick: '你是殉情出局' } as Record<string, string>,
  blockedOther: '这样出局，技能不能用',
  take: '你要带走',
  name: '你指定',
  up: '号码往上',
  down: '号码往下',
  endCampaign: '发言结束，去投票',
  endSpeech: '发言结束，去投票',
  endPk: '发言结束，再投一次',
  endWords: '遗言结束，天黑',
  skill: '技能',
  skillNone: '现在没有可以用的技能',
  skillNoneText: '每个人都有这个按钮，点了别人也不知道。',
  skills: {
    selfDestruct: { button: '自爆', text: '你马上出局，今天到此为止，直接天黑。' },
    duel: { button: '决斗', text: '翻牌决斗一人。是狼人他出局，是好人你出局。' },
    investigate: { button: '翻牌', text: '你拿到警徽。发言结束后，你必须指定一人出局。' },
    shoot: { button: '开枪', text: '带走一名还在场上的人。' },
    accuse: { button: '指定', text: '他会翻牌出局。' },
  } as Record<string, { button: string; text: string }>,

  won: { good: '好人胜利', wolf: '狼人胜利' } as Record<string, string>,
  wonOther: '第三方胜利',
  ended: '本局已结束',
  yourScore: '你的得分',
  mvp: 'MVP',
  again: '再来一局',
  waitAgain: '等房主再开一局',
  points: {
    win: '胜利', lose: '失败', voteEnemy: '投出狼人', voteGood: '投出好人', skillGood: '技能帮到好人', skillBad: '技能害了好人',
    wolfSheriff: '第一天当警长', charmGood: '带走好人', seerSheriff: '第一天当警长', seerExiled: '第一天被放逐', seerSurvived: '多活一天',
    followerExiled: '被放逐', followerKnifed: '被刀', wolfCountered: '技能没用上就出局',
  } as Record<string, string>,

  heading(s: DayStage): Heading {
    switch (s.kind) {
      case 'turnCheck': return { title: '天亮了，先看手机', sub: '看看自己有没有被转化。每个人都要看。' };
      case 'signup': return { title: s.day === 1 ? '天亮了，竞选警长' : '竞选警长', sub: '自己悄悄选。时间到以前，看不到别人选了什么。' };
      case 'campaign': return { title: '警上发言', sub: '在桌上轮流说。警上的人可以退水。' };
      case 'sheriffVote': return { title: '选谁当警长？', sub: '警下的人投票。退水的人第一轮不能投。' };
      case 'news': return { title: '法官公布', sub: '' };
      case 'exit': return { title: '处理出局技能', sub: '不管有没有人发动，都会等同样长的时间。' };
      case 'direction': return { title: `${s.sheriff} 号警长选发言顺序`, sub: '警长最后发言。不选就随机。' };
      case 'speech': return { title: '白天发言', sub: arrows(s.order) };
      case 'verdict': return { title: `${s.seat} 号侦探指定一人`, sub: '今天不投票，由侦探指定一人出局。' };
      case 'exileVote': return { title: s.round === 1 ? '放逐谁？' : '平票，再投一次', sub: s.round === 1 ? '投完前别人看不到你的票。可以投自己。' : '只能投平票的人，他们自己不能投。' };
      case 'exilePk': return { title: `${seatsZh(s.tied)}平票`, sub: '平票的人再发言，然后其他人再投一次。' };
      case 'lastWords': return { title: `${s.seat} 号留遗言`, sub: '说完就天黑。' };
      case 'over': return { title: zh.won[s.winner] ?? zh.wonOther, sub: `第 ${s.day} 天` };
    }
  },
  say(s: DayStage): string {
    switch (s.kind) {
      case 'turnCheck': return '天亮了，请睁眼。请每个人看一眼自己的手机。';
      case 'signup': return '天亮了，请睁眼。要竞选警长的，请在手机上选上警。';
      case 'campaign': return `请警上的玩家发言，从 ${s.order[0]} 号开始，${s.clockwise ? '号码往上' : '号码往下'}。`;
      case 'sheriffVote': return '请警下的玩家投票选警长。';
      case 'news': return s.events.map(zh.news).join('');
      case 'exit': return '请看手机，处理出局技能。';
      case 'direction': return `请 ${s.sheriff} 号警长选择发言顺序。`;
      case 'speech': return `请从 ${s.order[0]} 号开始发言，${s.clockwise ? '号码往上' : '号码往下'}。`;
      case 'verdict': return `请 ${s.seat} 号侦探指定一人出局。`;
      case 'exileVote': return s.round === 1 ? '请投票，选出今天要放逐的人。' : '请再投一次，只能投平票的人。';
      case 'exilePk': return `${seatsZh(s.tied)}平票，请再发言。`;
      case 'lastWords': return `请 ${s.seat} 号留遗言。`;
      case 'over': return `游戏结束，${zh.won[s.winner] ?? zh.wonOther}。`;
    }
  },
  news(e: PublicEvent): string {
    switch (e.type) {
      case 'signup': return e.seats.length ? `${seatsZh(e.seats)}上警。` : '没有人上警。';
      case 'nightDeaths': return e.seats.length ? `昨夜 ${seatsZh(e.seats)}出局。` : '昨夜是平安夜。';
      case 'followed': return `${seatsZh(e.seats)}跟着出局。`;
      case 'withdraw': return `${e.seat} 号退水。`;
      case 'sheriffElected': return `${e.seat} 号当选警长。`;
      case 'idiotRevealed': return `${e.seat} 号翻牌，是白痴，留在场上，之后不能投票。`;
      case 'lastStand': return `${e.seat} 号留在场上。`;
      case 'standIn': return `又平票了，${e.seat} 号是替罪羊。`;
      case 'disqualified': return `${e.seat} 号违规离场。`;
      case 'badgeTaken': return `${e.seat} 号拿到警徽。`;
      case 'exiled': return `${e.seat} 号被放逐。`;
      case 'selfDestruct': return `${e.seat} 号自爆。`;
      case 'badgeLost': return '警徽流失，这局没有警长。';
      case 'noExile': return '没有人出局。';
      case 'sheriffVote':
      case 'exileVote': return e.rows.length ? `票数：${e.rows.map((r) => `${r.target} 号 ${r.score} 票`).join('，')}。` : '没有人投票。';
      case 'cardLost': return `${e.seat} 号掉了一张牌。`;
      case 'revealed': return `${e.seat} 号翻牌，是${roles[e.role]!.name.zh}。`;
      case 'duel': return `${e.by} 号决斗 ${e.target} 号，${e.hit ? e.target : e.by} 号出局。`;
      case 'shoot': return `${e.by} 号开枪，带走 ${e.target} 号。`;
      case 'accuse': return `${e.by} 号指定 ${e.target} 号出局。`;
      case 'badgePassed': return e.by === e.target ? `${e.by} 号留着警徽。` : `${e.by} 号把警徽交给 ${e.target} 号。`;
      case 'badgeTorn': return `${e.by} 号撕掉警徽。`;
      case 'gameOver': return `游戏结束，${zh.won[e.winner] ?? zh.wonOther}。`;
    }
  },
};
const seatsZh = (list: number[]) => `${list.join('、')} 号`;
const arrows = (order: number[]) => order.join(' → ');

const seatsEn = (list: number[]) => `${list.length > 1 ? 'Seats' : 'Seat'} ${list.join(', ')}`;
const way = (clockwise: boolean) => (clockwise ? 'numbers going up' : 'numbers going down');
const en: typeof zh = {
  day: (n) => `Day ${n}`,
  peek: 'Hold for role',
  way: { exile: 'Exiled', night: 'Night', boom: 'Boom', love: 'Love', duel: 'Duel', shot: 'Shot', named: 'Named' },
  absent: 'Left',
  hurt: '1 card lost',
  sheriff: 'Sheriff',
  running: 'Runs',
  first: 'First',
  tied: 'Tied',
  words: 'Speaks',
  votedFor: (n) => `→ ${n}`,
  abstained: 'None',
  picked: 'Picked',

  turnCheck: 'Hold to see the result',
  turnedYes: 'You were turned',
  turnedYesText: 'You are on the wolf side now and win with the wolves.',
  turnedNo: 'You were not turned',
  turnedNoText: 'Your side has not changed.',
  run: 'Run',
  notRun: 'Do not run',
  runAsk: 'Run for sheriff?',
  runDone: 'Saved. Waiting for others',
  withdraw: 'Withdraw',
  onStage: 'Running',
  firstThen: (clockwise) => `speaks first, then ${way(clockwise)}`,
  youVote: 'You vote for',
  abstain: 'Abstain',
  confirmVote: 'Cast my vote',
  pickThenConfirm: 'Pick a seat, then confirm',
  endTalkAsk: 'Has everyone finished?',
  withdrawAsk: 'Withdraw?',
  withdrawAskText: 'You cannot become sheriff in this election afterwards.',
  voted: 'Voted. Waiting for others',
  cannotVote: 'You do not vote this round',
  confirm: 'Confirm',
  wait: 'Please wait',
  you: 'You',
  badgeAsk: 'Who gets the badge?',
  badgeAskText: 'Pick a player who is still in, or tear it up. No answer tears it up.',
  badgeTo: 'The badge goes to',
  tear: 'Tear up the badge',
  noShoot: 'Do not shoot',
  blockedTitle: 'Your skill cannot be used',
  blocked: { poison: 'You were poisoned', sealed: 'You were blocked by the Nightmare', lovesick: 'You left for love' },
  blockedOther: 'Leaving this way does not allow it',
  take: 'You shoot',
  name: 'You name',
  up: 'Numbers going up',
  down: 'Numbers going down',
  endCampaign: 'Talk is over, vote',
  endSpeech: 'Talk is over, vote',
  endPk: 'Talk is over, vote again',
  endWords: 'Done, night falls',
  skill: 'Skill',
  skillNone: 'No skill to use now',
  skillNoneText: 'Everyone has this button, so opening it tells nobody anything.',
  skills: {
    selfDestruct: { button: 'Self-destruct', text: 'You leave at once. The day ends and night falls.' },
    duel: { button: 'Duel', text: 'Reveal and duel one player. A wolf leaves. If good, you leave.' },
    investigate: { button: 'Reveal', text: 'You take the badge. After the talk you must name one player to leave.' },
    shoot: { button: 'Shoot', text: 'Take one player who is still in.' },
    accuse: { button: 'Name', text: 'That player reveals and leaves.' },
  },

  won: { good: 'The good side wins', wolf: 'The wolves win' },
  wonOther: 'The third side wins',
  ended: 'Game over',
  yourScore: 'Your score',
  mvp: 'MVP',
  again: 'Play again',
  waitAgain: 'Waiting for the host',
  points: {
    win: 'Won', lose: 'Lost', voteEnemy: 'Voted out a wolf', voteGood: 'Voted out a good player', skillGood: 'Skill helped', skillBad: 'Skill hurt a good player',
    wolfSheriff: 'Sheriff on day 1', charmGood: 'Took a good player', seerSheriff: 'Sheriff on day 1', seerExiled: 'Exiled on day 1', seerSurvived: 'Lived another day',
    followerExiled: 'Exiled', followerKnifed: 'Killed by wolves', wolfCountered: 'Out before using the skill',
  },

  heading(s) {
    switch (s.kind) {
      case 'turnCheck': return { title: 'Daybreak. Check your phone', sub: 'See whether you were turned. Everyone has to look.' };
      case 'signup': return { title: 'Who runs for sheriff?', sub: 'Choose in secret. Nobody sees it until time is up.' };
      case 'campaign': return { title: 'Candidates speak', sub: 'Take turns at the table. Candidates may withdraw.' };
      case 'sheriffVote': return { title: 'Who becomes sheriff?', sub: 'Players who are not running vote. Those who withdrew skip round 1.' };
      case 'news': return { title: 'The judge announces', sub: '' };
      case 'exit': return { title: 'Exit skills', sub: 'It always takes the same time, used or not.' };
      case 'direction': return { title: `Sheriff ${s.sheriff} picks the order`, sub: 'The sheriff speaks last. No pick means random.' };
      case 'speech': return { title: 'Open talk', sub: arrows(s.order) };
      case 'verdict': return { title: `Detective ${s.seat} names a player`, sub: 'No vote today. The Detective removes one player.' };
      case 'exileVote': return { title: s.round === 1 ? 'Who gets exiled?' : 'Tied. Vote again', sub: s.round === 1 ? 'Votes stay hidden until all are in. You may vote for yourself.' : 'Only the tied players can be chosen, and they do not vote.' };
      case 'exilePk': return { title: `${seatsEn(s.tied)} tied`, sub: 'They speak again, then the others vote again.' };
      case 'lastWords': return { title: `Last words of seat ${s.seat}`, sub: 'Night falls afterwards.' };
      case 'over': return { title: en.won[s.winner] ?? en.wonOther, sub: `Day ${s.day}` };
    }
  },
  say(s) {
    switch (s.kind) {
      case 'turnCheck': return 'Daybreak. Open your eyes. Everyone, look at your own phone.';
      case 'signup': return 'Daybreak. Open your eyes. If you want to be sheriff, choose Run on your phone.';
      case 'campaign': return `Candidates, please speak. Seat ${s.order[0]} starts, ${way(s.clockwise)}.`;
      case 'sheriffVote': return 'Everyone else, please vote for the sheriff.';
      case 'news': return s.events.map(en.news).join(' ');
      case 'exit': return 'Look at your phones for exit skills.';
      case 'direction': return `Sheriff, seat ${s.sheriff}, please choose the speaking order.`;
      case 'speech': return `Please talk. Seat ${s.order[0]} starts, ${way(s.clockwise)}.`;
      case 'verdict': return `Detective, seat ${s.seat}, please name one player to leave.`;
      case 'exileVote': return s.round === 1 ? 'Please vote for the player to exile today.' : 'Please vote again, only for the tied players.';
      case 'exilePk': return `${seatsEn(s.tied)} tied. Please speak again.`;
      case 'lastWords': return `Seat ${s.seat}, your last words, please.`;
      case 'over': return `Game over. ${en.won[s.winner] ?? en.wonOther}.`;
    }
  },
  news(e) {
    switch (e.type) {
      case 'signup': return e.seats.length ? `${seatsEn(e.seats)} running for sheriff.` : 'Nobody runs for sheriff.';
      case 'nightDeaths': return e.seats.length ? `Last night, out: ${seatsEn(e.seats).toLowerCase()}.` : 'Nobody left last night.';
      case 'followed': return `Leaving too: ${seatsEn(e.seats).toLowerCase()}.`;
      case 'withdraw': return `Seat ${e.seat} withdraws.`;
      case 'sheriffElected': return `Seat ${e.seat} is the sheriff.`;
      case 'idiotRevealed': return `Seat ${e.seat} reveals the Idiot, stays in, and can no longer vote.`;
      case 'lastStand': return `Seat ${e.seat} stays in.`;
      case 'standIn': return `Tied again. Seat ${e.seat} is the Scapegoat.`;
      case 'disqualified': return `Seat ${e.seat} leaves for breaking a rule.`;
      case 'badgeTaken': return `Seat ${e.seat} takes the badge.`;
      case 'exiled': return `Seat ${e.seat} is exiled.`;
      case 'selfDestruct': return `Seat ${e.seat} self-destructs.`;
      case 'badgeLost': return 'The badge is lost. There is no sheriff this game.';
      case 'noExile': return 'Nobody leaves.';
      case 'sheriffVote':
      case 'exileVote': return e.rows.length ? `Votes: ${e.rows.map((r) => `seat ${r.target}, ${r.score}`).join('; ')}.` : 'Nobody voted.';
      case 'cardLost': return `Seat ${e.seat} loses a card.`;
      case 'revealed': return `Seat ${e.seat} reveals: ${roles[e.role]!.name.en}.`;
      case 'duel': return `Seat ${e.by} duels seat ${e.target}. Seat ${e.hit ? e.target : e.by} leaves.`;
      case 'shoot': return `Seat ${e.by} shoots seat ${e.target}.`;
      case 'accuse': return `Seat ${e.by} names seat ${e.target}, who leaves.`;
      case 'badgePassed': return e.by === e.target ? `Seat ${e.by} keeps the badge.` : `Seat ${e.by} passes the badge to seat ${e.target}.`;
      case 'badgeTorn': return `Seat ${e.by} tears up the badge.`;
      case 'gameOver': return `Game over. ${en.won[e.winner] ?? en.wonOther}.`;
    }
  },
};

export const dayTexts: Record<Lang, typeof zh> = { zh, en };
export type DayText = typeof zh;
