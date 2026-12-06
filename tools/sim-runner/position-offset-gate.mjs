import { spawnSync } from 'node:child_process';

const env = { ...process.env, LEVEL_POSITION_OFFSET: '1' };
const node = process.execPath;
const steps = [
  ['campaign and save unit tests', [
    'node_modules/vitest/vitest.mjs', 'run',
    'tests/engine/level-position-offset.test.ts',
    'tests/engine/save-progression.test.ts',
    'tests/engine/campaign-credits.test.ts',
    'tests/engine/campaign-preceding-entry.test.ts',
    'tests/shared/carried-save-artifact.test.ts',
    'tests/shared/campaign-boundary.test.ts',
    '--maxWorkers=4',
  ]],
  ['fingerprint L1-L5', ['--import', 'tsx', 'tools/sim-runner/fingerprint.ts', '--levels', 'L1,L2,L3,L4,L5', '--strict-full', '--compare', 'tests/fixtures/sim-fingerprint/base.json']],
  ['fingerprint L6-L10', ['--import', 'tsx', 'tools/sim-runner/fingerprint.ts', '--levels', 'L6,L7,L8,L9,L10', '--strict-full', '--compare', 'tests/fixtures/sim-fingerprint/base.json']],
];

for (const [name, args] of steps) {
  console.log(`[position-offset-gate] ${name}`);
  const result = spawnSync(node, args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(`[position-offset-gate] FAILED: ${name} (exit ${result.status ?? 1})`);
    process.exit(result.status ?? 1);
  }
}
console.log('[position-offset-gate] PASS: save/campaign tests and both strict fingerprint halves are identical under offset 1');
