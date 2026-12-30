import type { Lang } from '../shared/boards.ts';
import type { GameView, PublicEvent, SeatStatus } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from './day-text.ts';
import { shownRole } from './known.ts';
import type { SeatLook } from './ui.tsx';

/** While these last, everyone sees who still runs for sheriff. */
const running = (stage: DayStage) => (stage.kind === 'campaign' || stage.kind === 'lastCall' || stage.kind === 'sheriffVote' ? stage.candidates : []);

/** What everybody may see on the seats by day. The phones and the big screen use the same. */
export function daySeats(game: GameView, stage: DayStage, lang: Lang, board: string): SeatLook[] {
  const t = dayTexts[lang];
  const votes = stage.kind === 'news' ? stage.events.findLast((e): e is Extract<PublicEvent, { votes: unknown }> => 'votes' in e)?.votes : undefined;
  const leaving = new Set(stage.kind === 'news' ? stage.events.flatMap(gone) : []);

  return game.seats.map((s): SeatLook => {
    const { seat } = s;
    const look = (tone: SeatLook['tone'], tag: string): SeatLook => ({ seat, tone, tag, known: shownRole(s, lang, board), shielded: !s.out && s.shielded, runs: !s.out && running(stage).includes(seat), sheriff: game.sheriff === seat });
    if (leaving.has(seat) && s.out) return look('leaving', t.way[s.out]);
    if (s.out) return look('away', t.way[s.out]);
    if (s.absent) return look('away', t.absent);
    if (votes && seat in votes) return look('normal', votes[seat] === null ? t.abstained : t.votedFor(votes[seat]!));

    const hurt = s.shielded ? t.shielded : s.hurt ? t.hurt : '';
    if (stage.kind === 'plea') return stage.seat === seat ? look('normal', t.speaks) : look('dim', hurt);
    switch (stage.kind) {
      case 'campaign':
        return stage.candidates.includes(seat) ? look('normal', stage.order[0] === seat ? t.first : t.running) : look('dim', stage.withdrawn.includes(seat) ? t.withdraw : hurt);
      case 'lastCall':
        return stage.candidates.includes(seat) ? look('normal', t.running) : look('dim', stage.withdrawn.includes(seat) ? t.withdraw : hurt);
      case 'sheriffVote':
        return stage.candidates.includes(seat) ? look('normal', t.running) : look('dim', hurt);
      case 'speech':
        return look('normal', stage.order[0] === seat ? t.first : hurt);
      case 'exilePk':
        return stage.tied.includes(seat) ? look('normal', t.tied) : look('dim', hurt);
      case 'exileVote':
        return stage.candidates.includes(seat) ? look('normal', stage.round === 2 ? t.tied : hurt) : look('dim', hurt);
      default:
        return look('normal', hurt);
    }
  }).map((look) => (stage.kind === 'lastWords' && stage.seats.includes(look.seat) ? { ...look, tag: t.words } : look));
}

/** How a seat left, for a player that everyone knows is out. */
export const goneTag = (s: SeatStatus, lang: Lang) => (s.out ? dayTexts[lang].way[s.out] : s.absent ? dayTexts[lang].absent : null);

function gone(e: PublicEvent): number[] {
  switch (e.type) {
    case 'nightDeaths':
    case 'followed': return e.seats;
    case 'exiled':
    case 'induced':
    case 'catLeaves':
    case 'woundedLeaves':
    case 'selfDestruct': return [e.seat];
    case 'sting': return e.targets;
    case 'revealed': return e.dead ? [e.seat] : [];
    case 'duel': return [e.hit ? e.target : e.by];
    case 'shoot':
    case 'take':
    case 'accuse': return [e.target];
    default: return [];
  }
}
