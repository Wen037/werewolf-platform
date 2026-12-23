import { DurableObject } from 'cloudflare:workers';
import { AccountStore, type Account } from './account-store.ts';

/** All accounts and sign-ins, in one database. */
export class Accounts extends DurableObject<Env> {
  private store: AccountStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new AccountStore((query, ...values) => ctx.storage.sql.exec(query, ...values).toArray());
  }

  async signIn(googleId: string, name: string, avatar: string): Promise<string> {
    return this.store.signIn(googleId, name, avatar, Date.now());
  }
  async find(session: string): Promise<Account | null> {
    return this.store.find(session, Date.now());
  }
  async rename(id: number, name: string, avatar: string): Promise<void> {
    this.store.rename(id, name, avatar);
  }
  async signOut(session: string): Promise<void> {
    await this.store.signOut(session);
  }
}
