import { expect } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { ruleSentinels } from './ruleSentinels';
import { files, registeredRules } from './architectureSupport';

export const scannerExemptions = new Map<string, number>([
  ['src/sim/outbreak/AllyTactics.ts:allies.restingDeck:!deck', 1],
  ['src/sim/ai/SpawnDirector.ts:director.frameRadiusM:dilation > 0', 4],
  ['src/sim/ai/SpawnDirector.ts:director.fallbackFrameScale:dilation > 0', 4],
  ['src/sim/ai/SpawnDirector.ts:director.frameRadiusM:w > 0', 1],
  ['src/sim/ai/SpawnDirector.ts:director.fallbackFrameScale:w > 0', 1],
  ['src/sim/followers/goal.ts:followers.briskSwayM:offset === 0', 1],
  ['src/sim/followers/goal.ts:followers.swayM:offset === 0', 1],
  ['src/sim/population/spawnQuotas.ts:director.spawnQuotas:!quotas', 1],
]);

export function unexemptSentinels<T extends { file: string; path: string; code: string }>(items: T[]): T[] {
  const remaining = new Map(scannerExemptions);
  return items.filter(item => {
    const key = `${item.file}:${item.path}:${item.code}`;
    const count = remaining.get(key) ?? 0;
    if (!count) return true;
    remaining.set(key, count - 1);
    return false;
  });
}

export function assertSentinelRules(): void {
  const found = ruleSentinels(
    files('src').filter(path => !path.includes('/levels/')),
    process.cwd(),
    singleLevelNullableObjectPaths(),
  );
  const offenders = unexemptSentinels(found);
  const fixtureRoot = mkdtempSync(resolve(tmpdir(), 'r10-sentinel-'));
  try {
    mkdirSync(resolve(fixtureRoot, 'src/sim/level'), { recursive: true });
    mkdirSync(resolve(fixtureRoot, 'src'), { recursive: true });
    writeFileSync(
      resolve(fixtureRoot, 'src/sim/level/levelRules.ts'),
      'export interface LevelRules { followers: { startDelayScale: number } }',
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/derived.ts'),
      `import type { LevelRules } from './sim/level/levelRules';
const rules: LevelRules = { followers: { startDelayScale: 1 } };
const leaf = rules.followers.startDelayScale;
const extra = leaf - 0;
if (extra <= 0) void 0;
const rounded = Math.round(10 * leaf);
if (rounded <= 0) void 0;
const bounded = Math.min(leaf, Math.max(leaf + 1, leaf / 2));
if (bounded <= 0) void 0;
`,
    );
    const derived = ruleSentinels(['src/derived.ts'], fixtureRoot);
    expect(derived.map(item => item.path)).toEqual(['followers.startDelayScale', 'followers.startDelayScale', 'followers.startDelayScale']);
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
  expect.soft(offenders, 'sentinel branches on rule leaves are switches; scanner exemptions stay test-local').toEqual([]);
}

export function singleLevelNullableObjectPaths(): Set<string> {
  const levels = new Map<string, { owners: Set<number>; nulls: number }>();
  registeredRules.forEach((rule, index) => {
    const visit = (value: unknown, path = ''): void => {
      if (value === null) {
        if (path) levels.set(path, { owners: levels.get(path)?.owners ?? new Set(), nulls: (levels.get(path)?.nulls ?? 0) + 1 });
        return;
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      const current = levels.get(path) ?? { owners: new Set<number>(), nulls: 0 };
      if (path) current.owners.add(index);
      levels.set(path, current);
      for (const [key, child] of Object.entries(value)) visit(child, path ? `${path}.${key}` : key);
    };
    visit(rule);
  });
  return new Set([...levels].filter(([, values]) => values.nulls > 0 && values.owners.size === 1).map(([path]) => path));
}

