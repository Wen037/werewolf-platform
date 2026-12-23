import { defineConfig, exports } from 'cf/config';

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
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
    },
  },
});
