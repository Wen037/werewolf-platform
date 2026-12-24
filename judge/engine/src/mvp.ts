import { RuleError } from './contract/index.ts';

/** 点赞：每人对同一玩家限一次，不能给自己点，出局后仍可点 */
export function addLike(likes: [from: number, to: number][], from: number, to: number): [number, number][] {
  if (from === to) throw new RuleError('notSelf');
  if (likes.some(([f, t]) => f === from && t === to)) throw new RuleError('alreadyDone');
  return [...likes, [from, to]];
}

/** 获胜的人里得分最高的；同分时比得赞数，仍相同就没有 MVP。返回一个座位或空。winners 用 GameState.winners；得赞数由外面传入，不传就不比。 */
export function mvp(winners: number[], score: Record<number, number>, likes: Record<number, number> = {}): number[] {
  const best = (list: number[], value: Record<number, number>) => {
    const max = Math.max(...list.map((x) => value[x] ?? 0));
    return list.filter((x) => (value[x] ?? 0) === max);
  };
  const top = best(best(winners, score), likes);
  return top.length === 1 ? top : [];
}
