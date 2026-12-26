import { defineConfig } from 'vitest/config';

// Many tests play whole games, which takes more than the usual 5 seconds on a busy machine.
export default defineConfig({ test: { include: ['tests/*.test.ts'], testTimeout: 30_000 } });
