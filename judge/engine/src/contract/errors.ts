/** 操作不合法。code 交给界面翻译成中文或英文。 */
export class RuleError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** 条件不成立就拒绝这次操作 */
export function need(ok: unknown, code: string): asserts ok {
  if (!ok) throw new RuleError(code);
}
