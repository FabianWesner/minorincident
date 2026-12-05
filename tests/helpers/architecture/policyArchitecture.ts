import { expect } from 'vitest';
import { booleanRulePaths, literalRulePaths, singleLevelBooleans, singleLevelLiterals, levelHookImplementations } from './levelPolicyImplementations';
import { registeredRules, singleLevelAllowlist } from './architectureSupport';

export function assertPolicyAllowlist(): void {
  expect(
    Object.values(singleLevelAllowlist).every(reason => reason.length > 20 && !reason.includes('\n')),
    'each exception needs a one-line justification',
  ).toBe(true);
}

export function singleLevelBooleanRules(): string[] {
  return singleLevelBooleans(booleanRulePaths(), registeredRules);
}

export function assertLiteralRules(): void {
  expect(
    registeredRules.map(rule => rule.infected.focusRetention),
    'focus retention is one shared rule with only the declared per-level data variants',
  ).toEqual(['never', 'never', 'authored-or-same-target', 'authored-or-same-target', 'never', 'never', 'never', 'never', 'never', 'never']);
  const singletonValues = singleLevelLiterals(literalRulePaths(), registeredRules, singleLevelAllowlist);
  expect.soft(singletonValues, 'one-level enum values count as switches; defaults count for every level').toEqual([]);
}

export function assertLiteralHooks(): void {
  const values = new Map<string, Set<string>>();
  levelHookImplementations(process.cwd(), values);
  const singleLevel = [...values]
    .filter(
      ([key, owners]) =>
        owners.size === 1 && !singleLevelAllowlist[`hooks.${key.split('=')[0]}`] && !singleLevelAllowlist[`hooks.${key.split('(')[0]}`],
    )
    .map(([key, owners]) => `${key} (${[...owners].join(', ')})`);
  expect.soft(singleLevel, 'literal hook arguments need at least two meaningful implementing levels per value').toEqual([]);
}

