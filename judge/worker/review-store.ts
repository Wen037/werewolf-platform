import { cleanEntries, FILL_HOURS, timeOf } from '../shared/fill.ts';
import { GUEST_DAYS, HISTORY_DAYS, type PastGame, type Review, type ReviewEvent } from '../shared/review.ts';
import { boardConfig } from './board.ts';
import { firstDay } from './game.ts';
import { sha256 } from './hash.ts';
import { renamed } from './renamed.ts';
import type { RoomState } from './room-state.ts';

/** The engine's version, see README.md. Stored with each game, because later rules may read its log differently. */
const ENGINE_VERSION = '0.16.0';

type RoomGame = NonNullable<RoomState['game']>;
interface Card { seat: number; no: number; role: string; copied: number }
interface Item { seat: number; no: number; key: string; points: number; target?: number; night?: number; day?: number }
interface Player { seat: number; account: number | null; name: string; avatar: string; won: number; score: number; mvp: number }
export interface FinishedGame {
  id: string;
  code: string;
  /** Null for a test room, and when the host was not signed in. */
  host: number | null;
  board: string;
  winner: string;
  lastDay: number;
  startedAt: number;
  players: Player[];
  cards: Card[];
  items: Item[];
  events: unknown[];
  /** The rules it was played by, with what the host changed. */
  rules: RoomGame['state']['rules'];
  /** Taken over by hand on this day, which players count like `lastDay`. */
  manual?: NonNullable<RoomGame['manual']>;
}

/**
 * The game to keep, once it is over. Null for a game that is already kept.
 */
export function finishedGame(s: RoomState): FinishedGame | null {
  const { game } = s;
  if (!game || game.stage.kind !== 'over' || game.kept) return null;
  const host = s.test ? null : (Object.values(s.members).find((m) => m.kind === 'host')?.account ?? null);
  const { stage, state } = game;
  const bySeat = new Map(Object.values(s.members).map((m) => [m.seat, m]));
  // One person may have joined on two phones. The game counts for the first seat only.
  const seen = new Set<number>();
  return {
    id: game.id,
    code: s.code,
    host,
    board: s.board,
    winner: stage.winner,
    lastDay: stage.day + firstDay(state),
    startedAt: game.deal,
    players: stage.players.map(({ seat, score }) => {
      const { name, avatar, account } = bySeat.get(seat)!;
      const counts = !s.test && account !== undefined && !seen.has(account);
      if (counts) seen.add(account);
      return { seat, account: counts ? account : null, name, avatar, won: Number(stage.winners.includes(seat)), score, mvp: Number(stage.mvp.includes(seat)) };
    }),
    cards: state.players.flatMap(({ seat, lost, cards }) => [...lost, ...cards].map((c, i) => ({ seat, no: i + 1, role: c.role, copied: Number('copied' in c && c.copied) }))),
    items: stage.players.flatMap(({ seat, items }) => items.map((x, i) => ({ ...x, seat, no: i + 1 }))),
    rules: state.rules,
    events: [...withRobot(state.log, game.robot), ...(game.manual ? [{ type: 'takeOver', public: true, day: game.manual.day }] : [])].map((e) => dated(e as object, firstDay(state))),
    ...(game.manual && { manual: { ...game.manual, day: game.manual.day + firstDay(state) } }),
  };
}

/** Reviews count days as the players did. */
const dated = (e: object, first: number) => ('day' in e && first ? { ...e, day: (e.day as number) + first } : e);

/** Adds whose vote the robot followed, which the engine knows nothing about. */
const withRobot = (log: RoomGame['state']['log'], robot: RoomGame['robot']): unknown[] =>
  log.flatMap((e): unknown[] => {
    const followed = e.type === 'exileVote' && robot?.follows.find((f) => f.day === e.day && f.round === e.round);
    return followed ? [e, { type: 'robotFollow', public: true, day: e.day, by: robot!.seat, target: followed.seat }] : [e];
  });

/** Without an account behind them, anyone could fill the database, so only the newest of these games stay. */
const GUEST_KEEP = 5_000;
/** The most past games in one list. */
const HISTORY_MAX = 200;

/** Finished games in the D1 database. The tables are in migrations/. */
export class ReviewStore {
  constructor(private db: D1Database) {}

  /**
   * One statement for each table, however many players there are, because the number of statements per request is limited.
   * Adding the same game twice changes nothing.
   */
  async add(g: FinishedGame, now = Date.now()) {
    if (g.host === null) return this.addGuest(g, now);
    const each = (into: string, fields: string, rows: unknown[]) =>
      this.db.prepare(`INSERT INTO ${into} SELECT ?, ${fields.split(' ').map((f) => `value ->> '${f}'`).join(', ')} FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(g.id, JSON.stringify(rows));
    await this.db.batch([
      this.db
        .prepare('INSERT INTO games (id, room_code, host_account_id, board_id, board_config, engine_version, winner, last_day, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(g.id, g.code, g.host, g.board, JSON.stringify({ ...boardConfig(g.board), rules: g.rules }), ENGINE_VERSION, g.winner, g.lastDay, g.startedAt, now),
      each('game_players (game_id, seat, account_id, name, avatar, won, score, is_mvp)', 'seat account name avatar won score mvp', g.players),
      each('game_cards (game_id, seat, card_no, role_id, copied)', 'seat no role copied', g.cards),
      each('score_items (game_id, seat, item_no, item, points, target_seat, night, day)', 'seat no key points target night day', g.items),
      this.db.prepare('INSERT INTO game_reviews (game_id, events) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(g.id, JSON.stringify(g.events)),
      ...(await this.manual(g, now)),
    ]);
  }

  private async manual({ id, manual: m }: FinishedGame, now: number) {
    if (!m) return [];
    return [this.db.prepare('INSERT INTO manual_games (game_id, day, out_seats, key_hash, open_until) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(id, m.day, JSON.stringify(m.out), await sha256(m.key), now + FILL_HOURS * 3_600_000)];
  }

  private async addGuest(g: FinishedGame, now: number) {
    const review: Review = {
      board: g.board, code: g.code, winner: g.winner, lastDay: g.lastDay, endedAt: now, guest: true,
      players: g.players.map(({ seat, name, avatar, won, mvp, score }) => ({
        seat, name, avatar, won: !!won, mvp: !!mvp, score,
        roles: g.cards.filter((c) => c.seat === seat).map((c) => c.role),
        items: g.items.filter((x) => x.seat === seat).map(({ key, points }) => ({ key, points })),
      })),
      events: g.events as Review['events'],
    };
    await this.db.batch([
      this.db.prepare('INSERT INTO guest_reviews (id, review, ended_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(g.id, JSON.stringify(review), now),
      this.db
        .prepare("INSERT INTO guest_review_players (account_id, review_id, seat) SELECT value ->> 'account', ?, value ->> 'seat' FROM json_each(?) WHERE true ON CONFLICT DO NOTHING")
        .bind(g.id, JSON.stringify(g.players.filter((p) => p.account !== null).map(({ account, seat }) => ({ account, seat })))),
      this.db.prepare('DELETE FROM guest_reviews WHERE ended_at < ?').bind(now - GUEST_DAYS * 86_400_000),
      this.db.prepare('DELETE FROM guest_reviews WHERE id IN (SELECT id FROM guest_reviews ORDER BY ended_at DESC LIMIT -1 OFFSET ?)').bind(GUEST_KEEP),
      this.db.prepare('DELETE FROM manual_games WHERE game_id NOT IN (SELECT id FROM games) AND game_id NOT IN (SELECT id FROM guest_reviews)'),
      ...(await this.manual(g, now)),
    ]);
  }

  /** The games that someone played or hosted lately, newest first. */
  async history(account: number, now = Date.now()): Promise<PastGame[]> {
    const { results } = await this.db
      .prepare(`SELECT g.id, g.board_id AS board, g.winner, g.ended_at AS endedAt, p.seat, p.won,
          (SELECT json_group_array(role_id) FROM (SELECT role_id FROM game_cards WHERE game_id = g.id AND seat = p.seat ORDER BY card_no)) AS roles
        FROM (SELECT game_id AS id FROM game_players WHERE account_id = ?1 UNION SELECT id FROM games WHERE host_account_id = ?1 AND ended_at > ?2) AS took
        JOIN games g ON g.id = took.id LEFT JOIN game_players p ON p.game_id = g.id AND p.account_id = ?1
        WHERE g.ended_at > ?2
        UNION ALL
        SELECT r.id, r.review ->> '$.board', r.review ->> '$.winner', r.ended_at, m.seat, p.value ->> 'won', p.value ->> 'roles'
        FROM guest_review_players m JOIN guest_reviews r ON r.id = m.review_id JOIN json_each(r.review, '$.players') p ON p.value ->> 'seat' = m.seat
        WHERE m.account_id = ?1 AND r.ended_at > ?2
        ORDER BY endedAt DESC LIMIT ${HISTORY_MAX}`)
      .bind(account, now - HISTORY_DAYS * 86_400_000)
      .all<Omit<PastGame, 'mine'> & { seat: number | null; won: number; roles: string }>();
    return renamed(results.map(({ seat, won, roles, ...game }) => ({ ...game, mine: seat === null ? null : { seat, won: !!won, roles: JSON.parse(roles) } })));
  }

  async find(id: string): Promise<Review | null> {
    const review = await this.recorded(id);
    if (!review?.events.some((e) => e.type === 'takeOver')) return review;
    const row = await this.manualRow(id);
    if (!row) return review;
    const entries = JSON.parse(row.entries) as ReviewEvent[];
    return {
      ...review,
      lastDay: Math.max(review.lastDay, ...entries.map((e) => timeOf(e).n)),
      events: [...review.events, ...entries.map((e) => ({ ...e, added: true as const }))],
      manual: { day: row.day, out: JSON.parse(row.out), until: row.until, filled: entries.length > 0 },
    };
  }

  private manualRow(id: string) {
    return this.db.prepare(`SELECT m.day, m.out_seats AS out, m.key_hash AS hash, m.open_until AS until, m.entries, g.host_account_id AS host, coalesce(g.board_id, r.review ->> '$.board') AS board
        FROM manual_games m LEFT JOIN games g ON g.id = m.game_id LEFT JOIN guest_reviews r ON r.id = m.game_id WHERE m.game_id = ?`)
      .bind(id).first<{ day: number; out: string; hash: string; until: number; entries: string; host: number | null; board: string }>();
  }

  /** Whether this is the host, by the key of their phone or by their account, and there is still time. */
  async mayFill(id: string, key: unknown, account: number | null, now = Date.now()): Promise<boolean> {
    const row = await this.manualRow(id);
    if (!row || now >= row.until) return false;
    return (account !== null && row.host === account) || (typeof key === 'string' && (await sha256(key)) === row.hash);
  }

  /** Replaces what the host added. What the site recorded is kept elsewhere and stays as it is. False when it cannot be read. */
  async fill(id: string, raw: unknown): Promise<boolean> {
    const row = await this.manualRow(id);
    const entries = row && cleanEntries(raw, row);
    if (!entries) return false;
    await this.db.prepare('UPDATE manual_games SET entries = ? WHERE game_id = ?').bind(JSON.stringify(entries), id).run();
    return true;
  }

  private async recorded(id: string): Promise<Review | null> {
    const row = await this.db
      .prepare(`SELECT g.board_id AS board, g.room_code AS code, g.winner, g.last_day AS lastDay, g.ended_at AS endedAt, r.events,
        (SELECT json_group_array(json_object('seat', seat, 'name', name, 'avatar', avatar, 'won', won, 'mvp', is_mvp, 'score', score)) FROM (SELECT * FROM game_players WHERE game_id = g.id ORDER BY seat)) AS players,
        (SELECT json_group_array(json_object('seat', seat, 'role', role_id)) FROM (SELECT * FROM game_cards WHERE game_id = g.id ORDER BY seat, card_no)) AS cards,
        (SELECT json_group_array(json_object('seat', seat, 'key', item, 'points', points)) FROM (SELECT * FROM score_items WHERE game_id = g.id ORDER BY seat, item_no)) AS items
        FROM games g JOIN game_reviews r ON r.game_id = g.id WHERE g.id = ?`)
      .bind(id)
      .first<Pick<Review, 'board' | 'code' | 'winner' | 'lastDay' | 'endedAt'> & Record<'events' | 'players' | 'cards' | 'items', string>>();
    if (!row) {
      const guest = await this.db.prepare('SELECT review FROM guest_reviews WHERE id = ?').bind(id).first<{ review: string }>();
      return guest && renamed(JSON.parse(guest.review) as Review);
    }
    const { events, players, cards, items, ...game } = row;
    const roles = JSON.parse(cards) as { seat: number; role: string }[];
    const points = JSON.parse(items) as { seat: number; key: string; points: number }[];
    return renamed({
      ...game,
      players: (JSON.parse(players) as Player[]).map(({ seat, name, avatar, won, mvp, score }) => ({
        seat, name, avatar, won: !!won, mvp: !!mvp, score,
        roles: roles.filter((c) => c.seat === seat).map((c) => c.role),
        items: points.filter((x) => x.seat === seat).map(({ key, points: n }) => ({ key, points: n })),
      })),
      events: JSON.parse(events),
    });
  }
}
