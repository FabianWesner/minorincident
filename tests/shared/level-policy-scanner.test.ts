/** Architecture scanner regressions: defaults, imported objects, aliases, spreads, wrappers, and absent callbacks. */
import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { booleanImplementations, booleanRulePaths, levelHookImplementations } from '../helpers/levelPolicyImplementations';

function fixture(run: (root: string, write: (path: string, text: string) => void) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'level-policy-scanner-'));
  const write = (path: string, text: string) => {
    const file = join(root, path);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, text);
  };
  try {
    for (let n = 1; n <= 10; n++) write(`src/levels/L${n}/hooks.ts`, `export const level${n}Hooks = {};`);
    run(root, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('boolean counts use effective defaults and computed values', () => {
  const paths = new Set(['behavior.enabled', 'behavior.nested.active']);
  const defaults = { behavior: { enabled: true, nested: { active: true } } };
  const rule = (overrides: Partial<typeof defaults.behavior>) => ({ behavior: { ...defaults.behavior, ...overrides } });
  const rules = Array.from({ length: 10 }, (_, n) => rule(n === 2 ? {} : { enabled: false }));
  expect([...booleanImplementations(paths, rules).get('behavior.enabled')!]).toEqual(['L3']);
  expect(booleanImplementations(paths, rules).get('behavior.nested.active')?.size).toBe(10);
  rules[2] = rule({ nested: { active: false } });
  expect(booleanImplementations(paths, rules).get('behavior.nested.active')?.size).toBe(9);
  expect([...booleanImplementations(paths, rules, false).get('behavior.nested.active')!]).toEqual(['L3']);
  const factory = (n: number) => ({ behavior: { enabled: n >= 3 } });
  expect([...booleanImplementations(paths, [factory(1), factory(2), factory(3)]).get('behavior.enabled')!]).toEqual(['L3']);
});

test('hook counts follow imported aliases, local constants, spreads, and wrappers; undefined is not an implementation', () => {
  fixture((root, write) => {
    write('src/levels/parts.ts', `export const strategy = { advance() {} };`);
    for (const n of [2, 7])
      write(
        `src/levels/L${n}/hooks.ts`,
        `
      import { strategy as imported } from '../parts';
      const local = { ...imported } as const;
      export const level${n}Hooks = { behavior: { ...local } } satisfies Record<string, unknown>;
    `,
      );
    write('src/levels/L1/hooks.ts', `export const level1Hooks = { behavior: { advance: undefined } };`);
    const implementations = levelHookImplementations(root);
    expect([...implementations.get('behavior.advance')!]).toEqual(['L2', 'L7']);
  });
});

test('boolean rule discovery follows nested aliases and interfaces', () => {
  fixture((root, write) => {
    write('src/sim/level/flags.ts', `export interface Flags { enabled: boolean; nested: { active: boolean } }`);
    write(
      'src/sim/level/levelRules.ts',
      `
      import type { Flags } from './flags';
      type Alias = Flags;
      export interface LevelRules { behavior: Alias; amount: number; names: readonly string[] }
    `,
    );
    expect([...booleanRulePaths(root)].sort()).toEqual(['behavior.enabled', 'behavior.nested.active']);
  });
});
