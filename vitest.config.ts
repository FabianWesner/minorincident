import { defineConfig } from 'vitest/config';
import ArchitectureCostReporter from './tools/qa/architectureCostReporter.js';

// Test strategy: docs/qa/test-strategy.md. Budget: tools/qa/test-budget.mjs.
// default: engine logic and code shared across levels (npm test, every change).
// nightly: the full-campaign bot, perf budgets and the QA invariants (npm run test:nightly).
export default defineConfig({
  define: { __QA_HOOKS__: 'true' },
  test: {
    reporters: ['default', new ArchitectureCostReporter()],
    environment: 'node',
    pool: 'threads',
    // Each loaded campaign world is large; two workers avoid heap pressure on the
    // busy development Mac. The Linux test runners (4 vCPU, `tools/remote/run.sh`)
    // use three so the default run stays inside its 4-min budget.
    maxWorkers: process.platform === 'linux' ? 3 : 2,
    testTimeout: 30_000,
    restoreMocks: true,
    setupFiles: ['tests/setup/node-gltf-images.ts', 'tests/setup/levels.ts', 'tests/setup/scenarios.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'default',
          include: [
            'tests/engine/**/*.test.ts',
            'tests/levels/**/*.test.ts',
            'tests/shared/**/*.test.ts',
            'tests/tools/**/*.test.ts',
          ],
          exclude: ['tests/shared/architecture/**'],
        },
      },
      {
        extends: true,
        // Architecture guards type-check the whole repository once per worker. Per-file cost is ratcheted by the
        // architecture cost reporter; this project's timeout is sized from measured guard durations.
        test: {
          name: 'architecture',
          include: ['tests/shared/architecture/**/*.test.ts'],
          exclude: ['tests/shared/architecture/cross-level-references.test.ts'],
          isolate: false,
          testTimeout: 90_000,
          hookTimeout: 90_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'architecture-fixtures',
          include: ['tests/shared/architecture/cross-level-references.test.ts'],
          isolate: true,
          maxWorkers: 1,
          testTimeout: 90_000,
          hookTimeout: 90_000,
        },
      },
      {
        extends: true,
        test: { name: 'nightly', include: ['tests/nightly/**/*.test.ts', 'tests/qa/invariants/**/*.test.ts'], testTimeout: 1_200_000 },
      },
    ],
  },
});
