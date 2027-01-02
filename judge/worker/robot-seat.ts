import type { RoleId } from '../engine/src/index.ts';
import { nextRandom } from '../engine/src/core/random.ts';
import { campCounts, findBoard } from '../shared/boards.ts';
import type { GameView, Stage } from '../shared/protocol.ts';
import type { DayAction } from './day.ts';
import * as play from './game.ts';
import * as mind from './robot.ts';

/** Time for the judge to finish asking the robot for something it has already decided. */
const ASK_MS = 8_000;

/**
 * The robot only gets a villager or a plain wolf. It is a wolf as often as anyone else at the table, so its seat alone
 * is no reason to suspect it. Everyone else is dealt what is left.
 */
export function dealWith(board: string, seat: number, seed: number): RoleId[] {
  const { roles, players, buries = [] } = findBoard(board)!;
  const s = { seed };
  const own = nextRandom(s, players) < campCounts(findBoard(board)!).wolf ? 'wolf' : 'villager';
  const deck = Object.entries(roles).flatMap(([role, n]) => Array<RoleId>(n).fill(role));
  for (const group of buries) deck.splice(deck.indexOf(group[nextRandom(s, group.length)]!), 1);
  deck.splice(deck.indexOf(own), 1);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = nextRandom(s, i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  deck.splice(seat - 1, 0, own);
  return deck;
}

export const seated = (g: play.Game, seat: number, seed: number): play.Game => ({ ...g, robot: mind.newRobot(seat, seed), ready: [seat] });

/** What the robot sees: exactly what a phone in its seat would get. */
const eyes = (g: play.Game, board: string): GameView => play.gameView(g, g.robot!.seat, board);
const own = (g: play.Game): play.Game => ({ ...g, robot: structuredClone(g.robot!) });

/** Whatever the robot does at once. Call after anything has changed. */
export function react(before: play.Game, board: string, seconds: play.Seconds, now: number): play.Game {
  if (!before.robot || before.stage.kind === 'cards' || before.stage.kind === 'manual' || before.stage.kind === 'over') return before;
  const g = own(before);
  const robot = g.robot!;
  const view = eyes(g, board);
  const { stage } = g;
  if (stage.kind === 'night') {
    const step = 'step' in stage ? stage.step : '';
    const replies = mind.answerPack(robot, view);
    const answered = replies.length ? { ...g, chat: [...g.chat, ...replies.map((reply) => ({ step, night: stage.night, seat: robot.seat, text: '', robot: reply }))] } : g;
    // The last of the pack to confirm, so that it can go by the others. Without them it waits for the time to be up.
    const left = answered.sure?.length ? play.unsure(answered, robot.seat) : null;
    if (left?.length !== 1 || left[0] !== robot.seat) return answered;
    const move = mind.knife(robot, view);
    return play.confirmKill(move ? play.move(answered, robot.seat, move, seconds, now) : answered, robot.seat, now);
  }
  const day = view.me!.day!;
  if (stage.kind === 'signup' && day.signedUp === undefined && view.seats[robot.seat - 1]!.out === null) {
    return play.dayAction(g, robot.seat, { type: 'signup', join: false }, seconds, now);
  }
  if (stage.kind === 'speech') return boom(g, view, seconds, now);
  // Nothing to wait for but the judge's question. An exit that asks everyone keeps its full time.
  const asked = (stage.kind === 'direction' && stage.sheriff === robot.seat) || (stage.kind === 'exit' && !stage.asks && !!day.badge);
  return asked ? { ...g, endsAt: Math.min(g.endsAt!, now + ASK_MS) } : g;
}

/** Whatever the robot does at the last moment, so that it can go by what the others did. The stage may have changed afterwards. */
export function finish(before: play.Game, board: string, seconds: play.Seconds): play.Game {
  if (!before.robot || before.endsAt === null) return before;
  const g = own(before);
  const robot = g.robot!;
  const view = eyes(g, board);
  const at = g.endsAt! - 1;
  const { stage } = g;
  const act = (a: DayAction) => play.dayAction(g, robot.seat, a, seconds, at);
  if (stage.kind === 'night') {
    const move = stage.part === 'act' && !g.sure?.includes(robot.seat) ? mind.knife(robot, view) : null;
    return move ? play.move(g, robot.seat, move, seconds, at) : g;
  }
  if (isVote(stage)) return stage.voters.includes(robot.seat) ? { ...g, ballots: { ...g.ballots, [robot.seat]: mind.vote(robot, view, (x) => g.ballots?.[x] ?? null) } } : g;
  if (stage.kind === 'lastCall') return boom(g, view, seconds, at);
  if (stage.kind === 'direction' && stage.sheriff === robot.seat) return act({ type: 'direction', clockwise: mind.roll(robot, 2) === 0 });
  const badge = view.me!.day?.badge;
  return stage.kind === 'exit' && badge ? act({ type: 'badge', target: mind.passBadge(robot, badge) }) : g;
}

const isVote = (s: Stage): s is Extract<Stage, { kind: 'sheriffVote' | 'exileVote' }> => s.kind === 'sheriffVote' || s.kind === 'exileVote';

/** Self-destructs if the pack asked for it last night. */
function boom(g: play.Game, view: GameView, seconds: play.Seconds, now: number): play.Game {
  const robot = g.robot!;
  if (robot.boom !== (g.stage as { day: number }).day || !view.me!.day?.skills.some((k) => k.skill === 'selfDestruct')) return g;
  robot.boom = null;
  return play.dayAction(g, robot.seat, { type: 'move', skill: 'selfDestruct', targets: [] }, seconds, now);
}
