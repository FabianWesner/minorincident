/**
 * Guard-cost ratchet for tests/shared/architecture (m5, docs/process/r26-guardcost-report.md). Wall time is not
 * comparable across machines, and with one shared program per worker the build cost lands on whichever file runs first,
 * so the ratchet counts work instead: TypeScript programs each architecture file builds. A guard that starts building
 * programs per case (the usual way guard cost explodes) fails here on every machine. Baseline: cost-baseline.json.
 */
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { architectureProgram } from '../helpers/architecture/architectureProgram';

// TypeScript's own performance counters (exported, used by tsc --extendedDiagnostics): every createProgram marks
// 'beforeProgram'. Its exports are read-only getters, so counting by wrapping createProgram is impossible.
// The counters are runtime exports without public typings, hence the narrow view; a TypeScript upgrade that drops them
// fails loudly here instead of silently counting zero.
type PerformanceCounters = { isEnabled(): boolean; enable(): boolean; getCount(mark: string): number };
const performance = (ts as unknown as { performance?: PerformanceCounters }).performance;
if (!performance) throw new Error('[architecture-cost] typescript no longer exports performance counters');
if (!performance.isEnabled()) performance.enable();
const programs = () => performance.getCount('beforeProgram');
const baseline = JSON.parse(readFileSync(resolve('tests/shared/architecture/cost-baseline.json'), 'utf8')) as { programs: Record<string, number> };

let before = 0;
// The one shared whole-repository program is built here, so its cost never lands on whichever file a worker runs first.
beforeAll(() => { architectureProgram(); before = programs(); });
afterAll(() => {
  const file = basename(expect.getState().testPath ?? '');
  const built = programs() - before;
  const allowed = baseline.programs[file];
  if (process.env.ARCHITECTURE_COST_REPORT) console.info(`[architecture-cost] ${file}: ${built} programs`);
  if (allowed === undefined) throw new Error(`[architecture-cost] ${file} has no program budget in cost-baseline.json`);
  if (built > allowed) throw new Error(`[architecture-cost] ${file} built ${built} TypeScript programs; its budget is ${allowed}`);
});
