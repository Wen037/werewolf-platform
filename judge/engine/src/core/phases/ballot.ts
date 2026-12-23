import { need, type Seat } from '../../contract/index.ts';

/** 投一票，投了不能改。返回是不是全员都投完了，投完就揭晓。 */
export function castVote(votes: Record<Seat, Seat | null>, voters: Seat[], candidates: Seat[], seat: Seat, target: Seat | null): boolean {
  need(voters.includes(seat), 'cannotVote');
  need(target === null || candidates.includes(target), 'badTarget');
  need(!(seat in votes), 'alreadyDone');
  votes[seat] = target;
  return voters.every((v) => v in votes);
}
