import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Guard-cost ratchet for tests/shared/architecture (docs/process/r26-guardcost-report.md).
// Runners differ 3-4x in speed, so absolute milliseconds cannot be compared across machines. Each guard file's share
// of the whole architecture run is compared with its baseline share instead: a guard that grows relative to the others
// fails, a uniformly slower machine does not. Partial runs (a filtered file list) are skipped, because shares are only
// meaningful over the complete set. Growth below FLOOR_MS (scaled to this machine) is noise and never fails.
const baselinePath = resolve('tests/shared/architecture/cost-baseline.json');
const FLOOR_MS = 2000;

export default class ArchitectureCostReporter {
  onTestRunEnd(modules) {
    const measured = new Map();
    for (const module of modules) {
      if (!module.moduleId.includes('/tests/shared/architecture/')) continue;
      measured.set(module.moduleId.split('/').at(-1), module.diagnostic().duration);
    }
    if (!measured.size) return;
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
    const expectedFiles = Object.keys(baseline.files);
    const unknown = [...measured.keys()].filter(file => !(file in baseline.files));
    for (const file of unknown) console.error(`[architecture-cost] no baseline for ${file}`);
    if (unknown.length) process.exitCode = 1;
    if (expectedFiles.some(file => !measured.has(file))) {
      console.info('[architecture-cost] partial architecture run: cost ratchet skipped');
      return;
    }
    const total = [...measured.values()].reduce((sum, ms) => sum + ms, 0);
    const baselineTotal = expectedFiles.reduce((sum, file) => sum + baseline.files[file], 0);
    const scale = total / baselineTotal;
    for (const file of expectedFiles) {
      const allowed = baseline.files[file] * scale * (1 + baseline.maxGrowthPercent / 100);
      const ms = measured.get(file);
      if (ms > allowed && ms - baseline.files[file] * scale > FLOOR_MS * scale) {
        console.error(`[architecture-cost] ${file}: ${ms.toFixed(0)}ms is above its share (${allowed.toFixed(0)}ms allowed on this machine, baseline ${baseline.files[file]}ms)`);
        process.exitCode = 1;
      }
    }
    console.info(`[architecture-cost] total ${total.toFixed(0)}ms (${scale.toFixed(2)}x baseline machine), worker peak RSS ${process.resourceUsage().maxRSS} KiB`);
  }
}
