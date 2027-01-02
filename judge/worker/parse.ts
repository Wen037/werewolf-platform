import { SPEAKING_FROM, WOLF_GUARD, type ClientMessage, type Envelope } from '../shared/protocol.ts';
import { RoomError } from './errors.ts';

const MESSAGE_LIMIT = 2000;

type Check = (v: unknown) => boolean;
const text: Check = (v) => typeof v === 'string';
const number: Check = (v) => typeof v === 'number';
const flag: Check = (v) => typeof v === 'boolean';
const optionalText: Check = (v) => v === undefined || text(v);
const seatOrNone: Check = (v) => v === null || Number.isInteger(v);
const tag: Check = (v) => v === undefined || (typeof v === 'string' && v.length <= 80);
const seats: Check = (v) => Array.isArray(v) && v.length <= 18 && v.every(Number.isInteger);

const fields: Record<ClientMessage['type'], Record<string, Check>> = {
  hello: { token: text, page: tag },
  sound: { on: flag, take: (v) => v === undefined || flag(v) },
  said: { at: text },
  close: {},
  sit: { seat: number },
  stand: {},
  leave: {},
  clearSeat: { seat: number },
  addRobot: { seat: number, lang: (v) => v === 'zh' || v === 'en' },
  setBoard: { board: text },
  setSeconds: { step: text, seconds: number },
  setSpeakingFrom: { rule: (v) => (SPEAKING_FROM as readonly unknown[]).includes(v) },
  setWolfGuard: { rule: (v) => (WOLF_GUARD as readonly unknown[]).includes(v) },
  start: {},
  swapCards: {},
  ready: {},
  nightfall: {},
  move: { skill: text, targets: seats, choice: optionalText },
  choose: { skill: text, targets: seats, choice: optionalText },
  confirmKill: {},
  takeBack: { skill: optionalText },
  chat: { text },
  signup: { join: flag },
  withdraw: {},
  vote: { target: seatOrNone },
  direction: { clockwise: flag },
  badge: { target: seatOrNone },
  next: {},
  goBack: {},
  endGame: {},
  takeOver: {},
  resume: {},
  reveal: { winner: text },
  carryOn: {},
  claim: { seat: seatOrNone },
  answerClaim: { claim: number, ok: flag },
  watch: { seat: number },
  skipStage: {},
  redeal: {},
};

/** Anything can arrive from a browser, so check every field before using it. */
export function parseMessage(raw: string | ArrayBuffer): ClientMessage & Envelope {
  if (typeof raw !== 'string' || raw.length > MESSAGE_LIMIT) throw new RoomError('badRequest');
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    throw new RoomError('badRequest');
  }
  const type = m?.type;
  const checks = typeof type === 'string' && Object.hasOwn(fields, type) ? fields[type as ClientMessage['type']] : null;
  if (!checks || !Object.entries(checks).every(([key, ok]) => ok(m[key])) || !tag(m.id) || !tag(m.at)) throw new RoomError('badRequest');
  return m as unknown as ClientMessage & Envelope;
}
