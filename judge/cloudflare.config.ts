import { bindings, defineConfig, exports, triggers } from 'cf/config';

/** Cloudflare refuses to deploy when a declared secret has no value, so only declare them once they exist. */
const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;
const turnstile = process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY;

export default defineConfig({
  worker: {
    name: 'werewolf-judge',
    compatibilityDate: '2026-06-01',
    entrypoint: 'worker/index.ts',
    workersDev: false,
    domains: ['judge.werewolf.sg'],
    // The old site still owns these two addresses. Routes go first, so removing them brings the old site back.
    triggers: ['werewolf.sg/*', 'www.werewolf.sg/*'].map((pattern) => triggers.fetch({ pattern, zone: 'werewolf.sg' })),
    observability: { enabled: true },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/.well-known/security.txt'],
    },
    env: {
      // The deploy looks the database up by name and passes its id.
      DB: bindings.d1({ name: 'werewolf-judge', id: process.env.D1_ID }),
      // Per network. The browser tests open rooms much faster than people do, and only a deploy has D1_ID.
      NEW_ROOMS: bindings.rateLimit({ namespace: '1', simple: { limit: process.env.D1_ID ? 10 : 1000, period: 60 } }),
      // Checking whether a room exists is cheap and public, so this only has to stop a scan of all 9000 numbers, not normal reconnects.
      ROOM_LOOKUPS: bindings.rateLimit({ namespace: '2', simple: { limit: process.env.D1_ID ? 60 : 1000, period: 60 } }),
      ROOM_JOINS: bindings.rateLimit({ namespace: '3', simple: { limit: process.env.D1_ID ? 60 : 2000, period: 60 } }),
      // 18 phones sharing Wi-Fi can retry every two seconds, about 540 connections a minute.
      ROOM_CONNECTIONS: bindings.rateLimit({ namespace: '4', simple: { limit: process.env.D1_ID ? 600 : 3000, period: 60 } }),
      ...(google && { GOOGLE_CLIENT_ID: bindings.secret(), GOOGLE_CLIENT_SECRET: bindings.secret() }),
      ...(process.env.RESEND_API_KEY && { RESEND_API_KEY: bindings.secret() }),
      ...(turnstile && { TURNSTILE_SITE_KEY: bindings.secret(), TURNSTILE_SECRET_KEY: bindings.secret() }),
    },
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
      // Replaced by the database before anyone could sign in.
      Accounts: exports.durableObject({ state: 'deleted' }),
    },
  },
});
