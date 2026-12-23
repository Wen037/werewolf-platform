import { bindings, defineConfig, exports } from 'cf/config';

/** Cloudflare refuses to deploy when a declared secret has no value, so only declare them once they exist. */
const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;

export default defineConfig({
  worker: {
    name: 'werewolf-judge',
    compatibilityDate: '2026-06-01',
    entrypoint: 'worker/index.ts',
    workersDev: false,
    domains: ['judge.werewolf.sg'],
    observability: { enabled: true },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      // The deploy looks the database up by name and passes its id.
      DB: bindings.d1({ name: 'werewolf-judge', id: process.env.D1_ID }),
      ...(google && { GOOGLE_CLIENT_ID: bindings.secret(), GOOGLE_CLIENT_SECRET: bindings.secret() }),
    },
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
      // Replaced by the database before anyone could sign in.
      Accounts: exports.durableObject({ state: 'deleted' }),
    },
  },
});
