import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, Envelope, ErrorCode, RoomView, ServerMessage, Ticket } from '../shared/protocol.ts';

/** A vote may last only five seconds, so a dead connection has to show before it starts. */
const PING_MS = 5_000;
/** Not shorter: a network can be slow without being dead, and connecting again there only costs more time. */
const ANSWER_MS = 4_000;
/** After a new connection, for a slow network. */
const CONFIRM_AGAIN_MS = 5_000;
/** Someone who just woke their phone is waiting, so give up on a quiet connection sooner. */
const WAKE_ANSWER_MS = 2_500;
/** Longer with every try, for a slow network. */
const CONNECT_MS = 4_000;
const CONNECT_MAX_MS = 12_000;
/** A stage that should be over by now, or a tap after this much silence: is the connection still there? */
const OVERDUE_MS = 1_500;
const QUIET_MS = 2_000;
/** After this long out of sight, phones have usually lost the connection without noticing. */
const AWAY_MS = 20_000;
const RETRY_MAX_MS = 2_000;

export type RoomStatus = 'connecting' | 'live' | 'reconnecting' | 'closed' | 'signedOut';

/** These need no confirmation: they are repeated on every connection, or show at once whether they worked. */
const untracked = new Set<ClientMessage['type']>(['hello', 'sound', 'said', 'close', 'watch', 'skipStage', 'redeal']);
/** A player needs to know when one of these did not count. */
const matters = new Set<ClientMessage['type']>(['move', 'choose', 'takeBack', 'confirmKill', 'chat', 'signup', 'withdraw', 'vote', 'direction', 'badge']);

/** crypto.randomUUID is missing when testing over plain http on a home network. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Keeps one room up to date, and reconnects by itself after a dropped network or a locked phone.
 * An action the server has not confirmed is sent again after reconnecting. The server counts it once,
 * and only if the stage it was meant for is still open.
 */
export function useRoom({ code, token }: Ticket) {
  const [room, setRoom] = useState<RoomView | null>(null);
  /** Server clock minus this device's clock. */
  const [clockGap, setClockGap] = useState(0);
  const [status, setStatus] = useState<RoomStatus>('connecting');
  const [error, setError] = useState<ErrorCode | null>(null);
  /** Actions on their way and not confirmed yet. */
  const [waiting, setWaiting] = useState<ClientMessage[]>([]);
  /** The action the server confirmed last. */
  const [done, setDone] = useState<ClientMessage | null>(null);
  /** How often another device took over the judge's voice from this one. */
  const [muted, setMuted] = useState(0);
  const post = useRef<(m: ClientMessage) => void>(() => {});

  useEffect(() => {
    let over = false;
    let attempts = 0;
    let tries = 0;
    let heardAt = 0;
    let stageEnd: number | undefined;
    let retry: number | undefined;
    let overdue: number | undefined;
    let due: { ws: WebSocket; at: number } | null = null;
    let unconfirmed: number | undefined;
    let socket: WebSocket | null = null;
    let hiddenAt: number | null = null;
    let at = '';
    const page = newId();
    const pending = new Map<string, ClientMessage & Envelope>();

    const finish = (last: 'closed' | 'signedOut') => {
      over = true;
      window.clearTimeout(retry);
      window.clearTimeout(overdue);
      window.clearTimeout(unconfirmed);
      window.clearTimeout(stageEnd);
      setStatus(last);
      socket?.close();
    };

    const settle = (id: string | undefined) => {
      const m = id === undefined ? undefined : pending.get(id);
      if (id !== undefined) pending.delete(id);
      if (!pending.size) window.clearTimeout(unconfirmed);
      setWaiting([...pending.values()]);
      return m;
    };

    /** Replaces the socket unless something arrives in time. The browser may not have noticed that it is dead. */
    const expectAnswer = (ws: WebSocket, ms: number) => {
      const at = Date.now() + ms;
      // Asking again, for example with every tap, must not put off the answer that is already due.
      if (due?.ws === ws && due.at <= at) return;
      window.clearTimeout(overdue);
      due = { ws, at };
      overdue = window.setTimeout(() => socket === ws && replace(), ms);
    };

    /** Other messages can still arrive while an action got lost, so this has a clock of its own. */
    const expectConfirmation = (ws: WebSocket, ms: number) => {
      window.clearTimeout(unconfirmed);
      unconfirmed = window.setTimeout(() => socket === ws && replace(), ms);
    };

    const replace = () => {
      const old = socket;
      socket = null;
      old?.close();
      connect();
    };

    const resend = (ws: WebSocket) => {
      for (const [id, m] of pending) {
        // The lobby shows whether a tap worked, and an old one could surprise people later.
        if (m.at === '' || at === '') settle(id);
        else ws.send(JSON.stringify(m));
      }
      if (pending.size) expectConfirmation(ws, CONFIRM_AGAIN_MS);
    };

    const connect = () => {
      window.clearTimeout(retry);
      setStatus((s) => (s === 'connecting' ? s : 'reconnecting'));
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`);
      let greeted = false;
      socket = ws;
      expectAnswer(ws, Math.min(CONNECT_MS * 2 ** tries++, CONNECT_MAX_MS));
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token, page } satisfies ClientMessage));
      ws.onmessage = (e: MessageEvent<string>) => {
        if (over || socket !== ws) return;
        window.clearTimeout(overdue);
        due = null;
        heardAt = Date.now();
        if (e.data === 'pong') return;
        const m: ServerMessage = JSON.parse(e.data);
        if (m.type === 'closed') finish('closed');
        else if (m.type === 'muted') setMuted((n) => n + 1);
        else if (m.type === 'done') setDone(settle(m.id) ?? null);
        else if (m.type === 'room') {
          at = m.room.game?.at ?? '';
          setRoom(m.room);
          setClockGap(m.now - Date.now());
          setStatus('live');
          window.clearTimeout(stageEnd);
          const endsAt = m.room.game?.endsAt;
          if (endsAt) stageEnd = window.setTimeout(() => check(ANSWER_MS), Math.max(0, endsAt - m.now) + OVERDUE_MS);
          if (greeted) return;
          greeted = true;
          attempts = 0;
          tries = 0;
          resend(ws);
        } else if (m.error === 'signedOut') finish('signedOut');
        else if (m.error === 'noRoom') finish('closed');
        else {
          const late = settle(m.id);
          if (m.error !== 'tooLate' || (late && matters.has(late.type))) setError(m.error);
        }
      };
      ws.onclose = () => {
        if (over || socket !== ws) return;
        window.clearTimeout(overdue);
        socket = null;
        setStatus((s) => (s === 'connecting' ? s : 'reconnecting'));
        // Out of sight there is nobody to connect for. `wake` does it.
        if (document.hidden) return;
        retry = window.setTimeout(greeted ? connect : checkRoom, Math.min(300 * 2 ** attempts++, RETRY_MAX_MS));
      };
    };

    /** A failed upgrade looks the same as no network, so ask whether the room still exists. */
    const checkRoom = async () => {
      const gone = await fetch(`/api/rooms/${code}`).then((r) => r.status === 404, () => false);
      if (over) return;
      if (gone) finish('closed');
      else if (!socket) connect();
    };

    const check = (ms: number) => {
      if (over || document.hidden || socket?.readyState !== WebSocket.OPEN) return;
      socket.send('ping');
      expectAnswer(socket, ms);
    };
    /** Someone who taps wants to act now. */
    const touch = () => {
      if (Date.now() - heardAt > QUIET_MS) check(ANSWER_MS);
    };

    /** The phone was unlocked, the page came back, or the network changed. Several of these can come at once. */
    const wake = () => {
      if (over) return;
      if (document.hidden) {
        hiddenAt ??= Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (!socket) {
        attempts = 0;
        connect();
      } else if (socket.readyState === WebSocket.OPEN) {
        if (away > AWAY_MS) return replace();
        check(WAKE_ANSWER_MS);
      }
    };

    post.current = (m) => {
      setError(null);
      const open = socket?.readyState === WebSocket.OPEN ? socket : null;
      // Meant for the stage on this screen: the second of two quick taps would skip the next one.
      if (untracked.has(m.type)) return open?.send(JSON.stringify(m.type === 'skipStage' ? { ...m, at } : m));
      const id = newId();
      const full = { ...m, id, at };
      pending.set(id, full);
      setWaiting([...pending.values()]);
      if (!open) return;
      open.send(JSON.stringify(full));
      expectConfirmation(open, ANSWER_MS);
    };

    connect();
    const timer = window.setInterval(() => check(ANSWER_MS), PING_MS);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    document.addEventListener('pointerdown', touch);
    return () => {
      over = true;
      window.clearTimeout(retry);
      window.clearTimeout(overdue);
      window.clearTimeout(unconfirmed);
      window.clearTimeout(stageEnd);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('online', wake);
      document.removeEventListener('pointerdown', touch);
      // The server ignores a message whose connection is closed already, so whoever leaves would keep the seat. It closes this one itself.
      const last = socket;
      if ([...pending.values()].some((m) => m.type === 'leave')) window.setTimeout(() => last?.close(), ANSWER_MS);
      else last?.close();
    };
  }, [code, token]);

  const send = useCallback((m: ClientMessage) => post.current(m), []);

  /** An error message goes away when the game moves on, but "did not count" stays until it can be read. */
  const at = room?.game?.at ?? '';
  useEffect(() => setError((e) => (e === 'tooLate' && at ? e : null)), [at]);

  return { room, status, error, waiting, done, clockGap, muted, send };
}
