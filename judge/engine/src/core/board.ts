import { dealtCount } from './deal.ts';
import {
  actionOf, FLOW_ACTIONS, isNightUsable, PassiveSkill, type BoardConfig, type Content, type Rules, type StepId,
} from '../contract/index.ts';

/** 把板子补全：没写的规则取默认值，夜间顺序和胜利条件自动排好 */
export function completeBoard(content: Content, b: BoardConfig): { rules: Rules; steps: StepId[]; wins: string[]; points: Record<string, number> } {
  const each = b.cardsEach ?? 1;
  const defaults = Object.fromEntries(Object.entries(content.options).map(([id, o]) => [id, o.byDefault(dealtCount(b) / each)]));
  const kinds = [...new Set(b.roles)].map((r) => content.roles[r]);
  const used = stepsOf(content, b);
  return {
    rules: { ...defaults, ...b.rules } as Rules,
    steps: b.night ?? content.nightOrder.filter((x) => used.has(x)),
    wins: [...new Set([...kinds.flatMap((r) => r.wins), ...(b.wins ?? content.defaultWins)])],
    points: { ...content.points, ...b.points },
  };
}

/** 这个板子的夜里要走哪几步 */
function stepsOf(content: Content, b: BoardConfig): Set<StepId> {
  const combos = (b.cardsEach ?? 1) > 1 ? Object.values(content.combos) : [];
  const wakes = (r: string, step: StepId) => {
    const skills = content.roles[r].night[step] ?? [];
    return !skills.length || skills.some((k) => !(k instanceof PassiveSkill) || k.wakesOn(b));
  };
  return new Set([...b.roles.flatMap((r) => [...content.roles[r].steps(), ...(b.rules?.guessRoles ? Object.keys(content.roles[r].joins ?? {}) : [])].filter((step) => wakes(r, step))), ...combos.flatMap((x) => Object.keys(x.night ?? {}))]);
}

/** 检查板子能不能开局。返回问题列表，空的就是没问题；界面可以在玩家自定义板子时使用。 */
export function boardProblems(content: Content, b: BoardConfig): { code: string; what?: string }[] {
  const bad = (code: string, list: string[]) => list.map((what) => ({ code, what }));
  const unknown = bad('unknownRole', b.roles.filter((r) => !Object.hasOwn(content.roles, r)));
  if (unknown.length) return unknown;
  const { steps, wins, rules, points } = completeBoard(content, b);
  const needed = stepsOf(content, b);
  const each = b.cardsEach ?? 1;
  const cards = Number.isInteger(each) && each >= 1 && dealtCount(b) % each === 0;
  const camps = new Set(b.roles.map((r) => content.roles[r].camp));
  return [
    ...(cards ? [] : [{ code: 'badCards' }]),
    // 每组都要有牌可以扣，扣的牌要在 roles 里
    ...((b.buries ?? []).every((group) => group.length > 0 && group.every((r) => b.roles.includes(r))) ? [] : [{ code: 'badBuries' }]),
    // 有人要用底牌，就一定要扣牌
    ...(!b.buries && b.roles.some((r) => content.roles[r].usesBuried) ? [{ code: 'badBuries' }] : []),
    // 不能有人拿到的全是复刻牌，那样没有牌可以复刻
    ...(b.roles.filter((r) => content.roles[r].copiesCard).length >= each ? [{ code: 'badCopies' }] : []),
    ...bad('unknownCombo', [...(b.mustDeal ?? []), ...(b.mustNotDeal ?? [])].filter((x) => !Object.hasOwn(content.combos, x))),
    ...(camps.size < 2 ? [{ code: 'needTwoCamps' }] : []),
    ...bad('missingStep', [...needed].filter((x) => !steps.includes(x))),
    ...bad('unknownWin', wins.filter((w) => !Object.hasOwn(content.wins, w))),
    // 每个能赢的阵营都要有人在场，否则那一方的条件永远达不成，或一开局就没有对手
    ...bad('nobodyInCamp', [...new Set(wins.map((w) => content.wins[w]?.camp).filter((c) => c && !camps.has(c)))]),
    ...bad('badRule', Object.keys(rules).filter((k) => !Object.hasOwn(content.options, k) || !content.options[k].values.includes(rules[k]))),
    ...bad('badPoints', Object.keys(points).filter((k) => !Object.hasOwn(content.points, k) || !Number.isFinite(points[k]))),
  ];
}

/** 启动时检查内容有没有写错，例如技能忘了登记、角色的夜间步骤没排进总顺序 */
export function checkContent(content: Content) {
  const { causes, skills, roles, boards } = content;
  const must = (ok: unknown, message: string) => {
    if (!ok) throw new Error(`内容定义有误：${message}`);
  };
  for (const id of ['exile', 'instead']) must(causes[id], `缺少死因 ${id}`);
  for (const [id, c] of Object.entries(causes)) must(!c.gives || skills[c.gives], `死因 ${id} 提到不存在的技能 ${c.gives}`);
  for (const id of ['sheriff', 'sheriffVotes', 'guardSaveClash', 'verdictTimeout', 'badgeLostAtSelfDestruct']) must(content.options[id], `缺少规则 ${id}`);
  for (const [id, k] of Object.entries(skills)) {
    must(k.id === id, `技能 ${k.id} 登记成了 ${id}`);
    must(!(FLOW_ACTIONS as readonly string[]).includes(actionOf(k)), `技能 ${id} 的操作名和流程操作重名`);
    if (isNightUsable(k) && k.step) must(content.nightOrder.includes(k.step), `夜间总顺序漏了技能 ${id} 的 ${k.step}`);
  }
  for (const [id, r] of Object.entries(roles)) {
    for (const k of r.allSkills()) must(skills[k.id] === k, `角色 ${id} 用了没有登记的技能 ${k.id}`);
    for (const k of Object.keys(r.untargetable)) must(skills[k], `角色 ${id} 提到不存在的技能 ${k}`);
    if (r.selfRole) must(roles[r.selfRole], `角色 ${id} 提到不存在的角色 ${r.selfRole}`);
    for (const x of [...r.knifeAfter, ...(r.copiedAs ? [r.copiedAs] : [])]) must(roles[x], `角色 ${id} 提到不存在的角色 ${x}`);
    for (const c of r.immune) must(causes[c], `角色 ${id} 用了不存在的死因 ${c}`);
    for (const step of [...r.steps(), ...Object.keys(r.joins ?? {})]) must(content.nightOrder.includes(step), `夜间总顺序漏了 ${id} 的 ${step}`);
  }
  for (const [id, x] of Object.entries(content.combos)) {
    for (const k of Object.values(x.night ?? {}).flat()) must(skills[k.id] === k, `组合 ${id} 用了没有登记的技能 ${k.id}`);
    for (const step of Object.keys(x.night ?? {})) must(content.nightOrder.includes(step), `夜间总顺序漏了 ${id} 的 ${step}`);
  }
  for (const step of Object.keys(content.notices)) must(content.nightOrder.includes(step), `夜间总顺序漏了 ${step}`);
  for (const [id, b] of Object.entries(boards)) {
    const problems = boardProblems(content, b);
    must(problems.length === 0, `板子 ${id}：${JSON.stringify(problems)}`);
  }
}
