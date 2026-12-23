import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, ErrorCode, RoomView, ServerMessage, Ticket } from '../shared/protocol.ts';

const PING_MS = 20_000;
const PONG_WAIT_MS = 8_000;
const RETRY_MAX_MS = 8_000;

export type RoomStatus = 'connecting' | 'live' | 'reconnecting' | 'closed' | 'signedOut';

/** Keeps one room up to date, and reconnects by itself after a dropped network or a locked phone. */
export function useRoom({ code, token }: Ticket) {
  const [room, setRoom] = useState<RoomView | null>(null);
  /** Server clock minus this device's clock. */
  const [clockGap, setClockGap] = useState(0);
  const [status, setStatus] = useState<RoomStatus>('connecting');
  const [error, setError] = useState<ErrorCode | null>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let over = false;
    let attempts = 0;
    let retry: number | undefined;
    let overdue: number | undefined;

    const finish = (last: 'closed' | 'signedOut') => {
      over = true;
      setStatus(last);
      socket.current?.close();
    };

    const connect = () => {
      window.clearTimeout(retry);
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`);
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token } satisfies ClientMessage));
      ws.onmessage = (e: MessageEvent<string>) => {
        window.clearTimeout(overdue);
        if (e.data === 'pong') return;
        const m: ServerMessage = JSON.parse(e.data);
        if (m.type === 'closed') finish('closed');
        else if (m.type === 'room') {
          attempts = 0;
          setRoom(m.room);
          setClockGap(m.now - Date.now());
          setStatus('live');
        } else if (m.error === 'signedOut') finish('signedOut');
        else if (m.error === 'noRoom') finish('closed');
        else setError(m.error);
      };
      ws.onclose = () => {
        window.clearTimeout(overdue);
        if (over || socket.current !== ws) return;
        setStatus((s) => (s === 'connecting' ? s : 'reconnecting'));
        retry = window.setTimeout(reconnect, Math.min(500 * 2 ** attempts++, RETRY_MAX_MS));
      };
    };

    /** A failed upgrade looks the same as no network, so ask whether the room still exists. */
    const reconnect = async () => {
      const gone = await fetch(`/api/rooms/${code}`).then((r) => r.status === 404, () => false);
      if (over) return;
      if (gone) finish('closed');
      else connect();
    };

    const check = () => {
      const ws = socket.current;
      if (over || document.hidden || ws?.readyState !== WebSocket.OPEN) return;
      ws.send('ping');
      window.clearTimeout(overdue);
      overdue = window.setTimeout(() => {
        // The socket is dead but the browser has not noticed. Replace it now.
        socket.current = null;
        ws.close();
        setStatus('reconnecting');
        void reconnect();
      }, PONG_WAIT_MS);
    };

    void reconnect();
    const ping = window.setInterval(check, PING_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      over = true;
      window.clearTimeout(retry);
      window.clearTimeout(overdue);
      window.clearInterval(ping);
      document.removeEventListener('visibilitychange', check);
      socket.current?.close();
    };
  }, [code, token]);

  const send = useCallback((m: ClientMessage) => {
    setError(null);
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(m));
  }, []);

  /** An error message goes away when the game moves on. */
  const stage = JSON.stringify(room?.game?.stage);
  useEffect(() => setError(null), [stage]);

  return { room, status, error, clockGap, send };
}
