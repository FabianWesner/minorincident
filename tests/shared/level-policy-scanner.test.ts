/** Architecture scanner regressions: defaults, imported objects, aliases, spreads, wrappers, and absent callbacks. */
import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  booleanImplementations,
  booleanRulePaths,
  levelHookImplementations,
  literalRulePaths,
} from '../helpers/levelPolicyImplementations';
import { ruleSentinels } from '../helpers/ruleSentinels';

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
    write(
      'src/sim/level/level.ts',
      `export interface LevelSimHooks { drive?(world: object, point: 'pose' | 'respawn' | null | undefined): boolean }`,
    );
    write(
      'src/levels/parts.ts',
      `
      export function drive(_world: object, renamed: 'pose' | 'respawn' | null | undefined) {
        if (renamed !== 'respawn') return false;
        return true;
      }
    `,
    );
    write(
      'src/levels/L2/hooks.ts',
      `
      import type { LevelSimHooks } from '../../sim/level/level';
      import { drive as imported } from '../parts';
      const local = { drive: imported };
      export const level2Hooks: LevelSimHooks = { ...local };
    `,
    );
    write(
      'src/levels/L7/hooks.ts',
      `
      import type { LevelSimHooks } from '../../sim/level/level';
      export const level7Hooks: LevelSimHooks = { drive(_world, renamed) {
        switch (renamed) { case 'pose': return true; default: return false; }
      } };
    `,
    );
    write(
      'src/levels/L3/hooks.ts',
      `
      import type { LevelSimHooks } from '../../sim/level/level';
      export const level3Hooks: LevelSimHooks = { drive: () => false };
    `,
    );
    write(
      'src/levels/L9/hooks.ts',
      `
      import type { LevelSimHooks } from '../../sim/level/level';
      export const level9Hooks: LevelSimHooks = { drive: (_world, renamed) => renamed === null || renamed === undefined };
    `,
    );
    const values = new Map<string, Set<string>>();
    levelHookImplementations(root, values);
    expect([...values.get('drive(point)="respawn"')!]).toEqual(['L2']);
    expect([...values.get('drive(point)="pose"')!]).toEqual(['L7']);
    expect([...values.get('drive(point)=null')!]).toEqual(['L9']);
    expect([...values.get('drive(point)=undefined')!]).toEqual(['L9']);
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
      export interface LevelRules { behavior: Alias; amount: number; names: readonly string[]; modes: { choice: 'a' | 'b' | null | undefined } | null }
    `,
    );
    expect([...booleanRulePaths(root)].sort()).toEqual(['behavior.enabled', 'behavior.nested.active']);
    expect([...literalRulePaths(root).get('modes.choice')!].sort()).toEqual(['null', 'string:a', 'string:b', 'undefined']);
    write(
      'src/sim/probe.ts',
      `
      import type { LevelRules } from './level/levelRules';
      declare const rules: LevelRules;
      const { amount: alias } = rules;
      const local = rules.amount;
      if (alias === 0 || Infinity === local || rules.amount !== null) console.log('branch');
      if (local > 0 && rules.behavior.enabled) console.log('enabled');
      if (local > 12) console.log('ordinary physical comparison');
      const check = (ticks: number) => (ticks) === (Infinity);
      check(rules.amount);
      if (alias > (0) && local < 12) console.log('parenthesized branch');
      if (0 < alias && local < 12) console.log('reversed branch');
    `,
    );
    expect(ruleSentinels(['src/sim/probe.ts'], root).map(item => item.path)).toEqual(Array(7).fill('amount'));
    write('src/sim/probe.ts', `
      import type { LevelRules } from './level/levelRules';
      declare const rules: LevelRules;
      const a = rules.modes ? 1 : 0;
      const b = rules.modes && 1;
      const c = rules.modes || 0;
      while (rules.modes) break;
      for (; rules.modes;) break;
      const d = rules.modes?.choice;
    `);
    const matches = ruleSentinels(['src/sim/probe.ts'], root, new Set(['modes']));
    expect(matches.map(item => item.code)).toEqual(Array(5).fill('rules.modes'));
  });
});
