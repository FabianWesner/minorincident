import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, [
  '--import', 'tsx', 'tools/sim-runner/fingerprint-gate.ts', '--campaign-tests', '--env', 'LEVEL_ORDER_PAD=1',
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
