import type { Seat } from '../contract/index.ts';

type Votes = Record<Seat, Seat | null>;

/** 计票。没有状态，警长竞选和放逐共用。 */
export const VoteCounter = {
  /** 每个候选人的得票，以及最高票是谁；没人得票时 top 是空的。extra 里的人每出现一次多一票。 */
  tally(candidates: Seat[], votes: Votes, weight: (voter: Seat) => number = () => 1, extra: Seat[] = []) {
    const rows = candidates
      .map((target) => {
        const voters = Object.keys(votes).map(Number).filter((v) => votes[v] === target);
        const more = extra.filter((x) => x === target).length;
        return { target, voters, score: voters.reduce((sum, v) => sum + weight(v), more), ...(more && { extra: more }) };
      })
      .filter((r) => r.score > 0);
    const max = Math.max(0, ...rows.map((r) => r.score));
    return { rows, top: rows.filter((r) => r.score === max).map((r) => r.target) };
  },
  /** 没投的人补成弃票 */
  fill: (voters: Seat[], votes: Votes): Votes => Object.fromEntries(voters.map((v) => [v, votes[v] ?? null])),
};
