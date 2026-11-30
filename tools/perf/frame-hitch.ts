/**
 * Frame-hitch check (PO checklist Q-126: no gameplay frame over 200 ms), moved out of the functional smoke because it is
 * a timing assertion and flaked under lane load. Runs the L1 handover smoke spec alone in an exclusive quiet window
 * (tools/perf/quiet-run.sh) on the QA build, then fails if any recorded frame gap exceeds the limit.
 *
 *   npm run build:qa && npx tsx tools/perf/frame-hitch.ts [--limit 200] [--no-run]
 * --no-run evaluates the gaps of the last smoke run (test-results/perf/l1-frame-gaps.json) without starting a browser.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const limitIndex = args.indexOf('--limit');
const limit = limitIndex < 0 ? 200 : Number(args[limitIndex + 1]);
const file = 'test-results/perf/l1-frame-gaps.json';
if (!args.includes('--no-run')) {
  const run = spawnSync(
    'sh',
    [
      'tools/perf/quiet-run.sh',
      'npx',
      'playwright',
      'test',
      'tests/e2e/smoke.spec.ts',
      '--project=chromium',
      '--grep',
      'L1 handover',
      '--workers=1',
    ],
    { stdio: 'inherit' },
  );
  if (run.status !== 0) {
    console.error(`[frame-hitch] the L1 handover run failed (exit ${run.status}); no timing verdict`);
    process.exit(run.status ?? 1);
  }
}
const { at, gaps } = JSON.parse(readFileSync(file, 'utf8')) as { at: string; gaps: number[] };
const over = gaps.filter(g => g > limit);
const max = Math.max(...gaps);
console.log(`[frame-hitch] ${gaps.length} frames from ${at}: max ${max.toFixed(0)} ms, ${over.length} over ${limit} ms`);
if (over.length) {
  console.error(`[frame-hitch] FAIL: frames over ${limit} ms: ${over.map(g => g.toFixed(0)).join(', ')}`);
  process.exitCode = 1;
}
