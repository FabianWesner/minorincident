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
  singleLevelBooleans,
  singleLevelLiterals,
} from '../helpers/levelPolicyImplementations';
import { ruleSentinels } from '../helpers/ruleSentinels';
import { architectureProgram } from '../helpers/architectureProgram';
import { forbiddenImportEdges, packageCycles, packageGraph, srcImportEdges } from '../helpers/packageGraph';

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

test('planted package cycles and forbidden value and type edges are rejected', () => {
  fixture((root, write) => {
    write(
      'src/sim/ai/a.ts',
      `import '../../render/view';\nimport type { View } from '../../render/view';\nexport type Token = View;\nexport const thing = 1;`,
    );
    write('src/render/view.ts', `import '../sim/ai/a';\nexport type View = {};`);
    write('src/data/table.ts', `import type { Token } from '../sim/ai/a';\nimport { thing } from '../sim/ai/a';\nvoid thing;`);
    write('src/other/use.ts', `import '../../tests/probe';`);
    write('tests/probe.ts', `export const probe = true;`);
    const edges = srcImportEdges(root, true);
    const forbidden = forbiddenImportEdges(edges);
    expect(forbidden.map(edge => [edge.from, edge.to, edge.typeOnly]).sort()).toEqual([
      ['src/data/table.ts', 'src/sim/ai/a.ts', false],
      ['src/other/use.ts', 'tests/probe.ts', false],
      ['src/sim/ai/a.ts', 'src/render/view.ts', false],
      ['src/sim/ai/a.ts', 'src/render/view.ts', true],
    ]);
    const cycles = packageCycles(packageGraph(edges.filter(edge => !edge.typeOnly)));
    expect(cycles).toEqual([['render', 'sim/ai']]);
    expect(() => expect(cycles).toEqual([])).toThrow();
    expect(() => expect(forbidden).toEqual([])).toThrow();
  });
});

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

test('indexed rule literals retain the contract import scope and explicit overlapping literals', () => {
  fixture((root, write) => {
    write(
      'src/sim/level/events.ts',
      `export interface Events {}\nexport type Event = Events[keyof Events] | { type: 'core' | 'shared' };\nexport type Single = Events[keyof Events] | { type: 'core' };\nexport type Indirect = Event['type'];\nexport type Kind<T extends { type: string }> = T['type'];\nexport type PickKey<T, K extends keyof T> = T[K];`,
    );
    write(
      'src/levels/augmentation.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Events { L1: { type: 'augmented' | 'shared' } } }`,
    );
    const contract = `import type { Event, Single, Kind, PickKey, Indirect as Alias } from './events';\ntype LocalAlias = Alias;\nexport interface LevelRules { event: Event['type'] | null; explicit: Event['type'] | 'augmented' | null; single: Single['type']; indirect: LocalAlias | null; generic: Kind<Event> | null; genericKey: PickKey<Event, 'type'> | null }`;
    write('src/sim/level/levelRules.ts', contract);
    let program = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    let paths = literalRulePaths(root, program);
    const normalize = (entries: Map<string, Set<string>>) =>
      [...entries].map(([key, values]) => [key, [...values].sort()]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(normalize(paths)).toEqual(normalize(literalRulePaths(root)));
    expect([...paths.get('event')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...paths.get('explicit')!].sort()).toEqual(['null', 'string:augmented', 'string:core', 'string:shared']);
    expect(paths.has('single')).toBe(false);
    expect([...paths.get('indirect')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...paths.get('generic')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...paths.get('genericKey')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    write('src/sim/level/levelRules.ts', `import '../../levels/augmentation';\n${contract}`);
    program = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    paths = literalRulePaths(root, program);
    expect(normalize(paths)).toEqual(normalize(literalRulePaths(root)));
    expect([...paths.get('event')!].sort()).toEqual(['null', 'string:augmented', 'string:core', 'string:shared']);
    expect([...paths.get('single')!].sort()).toEqual(['string:augmented', 'string:core', 'string:shared']);
    expect([...paths.get('generic')!].sort()).toEqual(['null', 'string:augmented', 'string:core', 'string:shared']);
    expect([...paths.get('genericKey')!].sort()).toEqual(['null', 'string:augmented', 'string:core', 'string:shared']);
  });
});

test('out-of-scope widening cannot hide a literal rule', () => {
  fixture((root, write) => {
    write('src/sim/level/events.ts', `export interface Events {}\nexport type Event = Events[keyof Events] | { type: 'core' | 'shared' };`);
    write(
      'src/levels/augmentation.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Events { L1: { type: string } } }`,
    );
    write(
      'src/sim/level/levelRules.ts',
      `import type { Event } from './events';\nexport interface LevelRules { event: Event['type'] | null }`,
    );
    const shared = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    const isolated = literalRulePaths(root);
    const combined = literalRulePaths(root, shared);
    expect([...isolated.get('event')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...combined.get('event')!].sort()).toEqual([...isolated.get('event')!].sort());
    const rules = Array.from({ length: 10 }, (_, index) => ({ event: index === 0 ? 'core' : 'shared' }));
    expect(singleLevelLiterals(combined, rules)).toEqual(['event=core (L1)']);
  });
});

test('unimported declaration augmentations do not widen the isolated contract', () => {
  fixture((root, write) => {
    write('src/sim/level/events.ts', `export interface Events {}\nexport type Event = Events[keyof Events] | { type: 'core' | 'shared' };`);
    write(
      'src/levels/augmentation.d.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Events { L1: { type: string } } }`,
    );
    const contract = `import type { Event } from './events';\nexport interface LevelRules { event: Event['type'] | null }`;
    write('src/sim/level/levelRules.ts', contract);
    const shared = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.d.ts']);
    expect([...literalRulePaths(root, shared).get('event')!].sort()).toEqual([...literalRulePaths(root).get('event')!].sort());
    write('src/sim/level/levelRules.ts', `import '../../levels/augmentation';\n${contract}`);
    const imported = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.d.ts']);
    expect(literalRulePaths(root, imported).has('event')).toBe(literalRulePaths(root).has('event'));
  });
});

test('out-of-scope widening cannot hide a literal rule through Extract', () => {
  fixture((root, write) => {
    write('src/sim/level/events.ts', `export interface Events {}\nexport type Event = Events[keyof Events] | { type: 'core' | 'shared' };`);
    write(
      'src/levels/augmentation.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Events { L1: { type: string } } }`,
    );
    write(
      'src/sim/level/levelRules.ts',
      `import type { Event } from './events';\nexport interface LevelRules { event: Extract<Event['type'], 'core' | 'shared'> | null; wide: Extract<Event['type'], string> | null; excluded: Exclude<Event['type'], 'other'> | null }`,
    );
    const shared = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    const isolated = literalRulePaths(root);
    const combined = literalRulePaths(root, shared);
    expect([...isolated.get('event')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...combined.get('event')!].sort()).toEqual([...isolated.get('event')!].sort());
    expect([...combined.get('wide')!].sort()).toEqual([...isolated.get('wide')!].sort());
    expect([...combined.get('excluded')!].sort()).toEqual([...isolated.get('excluded')!].sort());
    const rules = Array.from({ length: 10 }, (_, index) => ({ event: index === 0 ? 'core' : 'shared' }));
    expect(singleLevelLiterals(combined, rules)).toContain('event=core (L1)');
  });
});

test('out-of-scope widening cannot change a conditional filter', () => {
  fixture((root, write) => {
    write(
      'src/sim/level/events.ts',
      `export interface Events {}\nexport interface Filters {}\nexport type Event = Events[keyof Events] | { type: 'core' | 'shared' };\nexport type Filter = Filters[keyof Filters] | { type: 'other' };`,
    );
    write(
      'src/levels/augmentation.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Filters { L1: { type: string } } }`,
    );
    const contract = `import type { Event, Filter } from './events';\nexport interface LevelRules { event: Exclude<Event['type'], Filter['type']> | null }`;
    write('src/sim/level/levelRules.ts', contract);
    const shared = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    const isolated = literalRulePaths(root);
    const combined = literalRulePaths(root, shared);
    expect([...isolated.get('event')!].sort()).toEqual(['null', 'string:core', 'string:shared']);
    expect([...combined.get('event')!].sort()).toEqual([...isolated.get('event')!].sort());
    const rules = Array.from({ length: 10 }, (_, index) => ({ event: index === 0 ? 'core' : 'shared' }));
    expect(singleLevelLiterals(combined, rules)).toContain('event=core (L1)');
    write('src/sim/level/levelRules.ts', `import '../../levels/augmentation';\n${contract}`);
    const imported = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    expect(literalRulePaths(root, imported).has('event')).toBe(literalRulePaths(root).has('event'));
  });
});

test('out-of-scope widening cannot hide a boolean rule', () => {
  fixture((root, write) => {
    write(
      'src/sim/level/events.ts',
      `export interface Events {}\nexport type Event = Events[keyof Events] | { enabled: boolean; group: { enabled: boolean; mode: 'a' | 'b' } };`,
    );
    write(
      'src/levels/augmentation.ts',
      `import '../sim/level/events';\ndeclare module '../sim/level/events' { interface Events { L1: { enabled: string; group: { other: string } } } }`,
    );
    const contract = `import type { Event } from './events';\nexport interface LevelRules { enabled: Event['enabled']; selected: Extract<Event['enabled'], boolean>; group: Event['group'] }`;
    write('src/sim/level/levelRules.ts', contract);
    const shared = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    const isolated = booleanRulePaths(root);
    const combined = booleanRulePaths(root, undefined, undefined, shared);
    expect([...isolated]).toEqual(['enabled', 'selected', 'group.enabled']);
    expect([...combined]).toEqual([...isolated]);
    const rules = Array.from({ length: 10 }, (_, index) => ({
      enabled: index === 0,
      selected: index === 0,
      group: { enabled: index === 0, mode: index === 0 ? 'a' : 'b' },
    }));
    expect(singleLevelBooleans(combined, rules)).toContain('enabled');
    expect(singleLevelBooleans(combined, rules)).toContain('group.enabled');
    const literals = literalRulePaths(root, shared);
    expect([...literals.get('group.mode')!].sort()).toEqual([...literalRulePaths(root).get('group.mode')!].sort());
    expect(singleLevelLiterals(literals, rules)).toContain('group.mode=a (L1)');
    write('src/sim/level/levelRules.ts', `import '../../levels/augmentation';\n${contract}`);
    const imported = architectureProgram(root, ['src/sim/level/levelRules.ts', 'src/levels/augmentation.ts']);
    expect([...booleanRulePaths(root, undefined, undefined, imported)]).toEqual([...booleanRulePaths(root)]);
    expect([...literalRulePaths(root, imported)]).toEqual([...literalRulePaths(root)]);
  });
});

test('sentinel tracing revisits earlier callers when paths arrive through later calls', () => {
  fixture((root, write) => {
    write('src/sim/level/levelRules.ts', `export interface LevelRules { amount: number }`);
    write(
      'src/sim/probe.ts',
      `import type { LevelRules } from './level/levelRules';
       declare const rules: LevelRules;
       function leaf(value: number) { if (value === 0) return true; return false; }
       function middle(value: number) { return leaf(value); }
       function first(value: number) { return middle(value); }
       first(rules.amount);`,
    );
    const findings = ruleSentinels(['src/sim/probe.ts'], root);
    expect(findings.map(item => [item.path, item.code])).toEqual([['amount', 'value === 0']]);
  });
});

test('sentinel tracing retains every path across many reversed call chains', () => {
  fixture((root, write) => {
    write(
      'src/sim/level/levelRules.ts',
      `export interface LevelRules { amount:number; delay:number; nested:{limit:number}; optional:{value:number}|null }`,
    );
    const lines = [`import type { LevelRules } from './level/levelRules';`, `declare const rules: LevelRules;`];
    for (let i = 0; i < 32; i++) {
      const leaf = ['amount', 'delay', 'nested.limit'][i % 3];
      lines.push(`function sink${i}(a:number){ if(a === 0 || a === Infinity) return 1; return 0; }`);
      lines.push(`function forward${i}(a:number){ return sink${i}(a); }`);
      lines.push(`function start${i}(a:number){ return forward${i}(a); }`);
      lines.push(`const alias${i}=rules.${leaf}; start${i}(alias${i});`);
    }
    lines.push(
      `const {amount: renamed}=rules; const wrap=()=>renamed; if(wrap()===0) console.log(renamed); if(rules.optional) console.log(rules.optional.value);`,
    );
    write('src/sim/probe.ts', lines.join('\n'));
    const findings = ruleSentinels(['src/sim/probe.ts'], root, new Set(['optional']));
    expect(findings).toHaveLength(66);
    expect(findings.filter(item => item.path === 'amount')).toHaveLength(23);
    expect(findings.filter(item => item.path === 'delay')).toHaveLength(22);
    expect(findings.filter(item => item.path === 'nested.limit')).toHaveLength(20);
    expect(findings.filter(item => item.path === 'optional')).toHaveLength(1);
  });
});

test('planted policy violations still fail the empty-guard contract for every scanned shape', () => {
  fixture((root, write) => {
    write('src/sim/level/levelRules.ts', `export interface LevelRules { enabled: boolean; mode: 'idle' | 'armed'; amount: number }`);
    write('src/sim/level/level.ts', `export interface LevelSimHooks { drive?(world: object, point: 'pose' | 'respawn'): boolean }`);
    write(
      'src/levels/L1/hooks.ts',
      `export const level1Hooks = { drive(_world: object, point: 'pose' | 'respawn') { return point === 'respawn'; } };`,
    );
    write('src/sim/probe.ts', `declare const rules: import('./level/levelRules').LevelRules; if (rules.amount === 0) void rules;`);

    const rejectEmptyGuard = (finding: unknown): void => expect(() => expect(finding).toEqual([])).toThrow();
    const booleanPath = [...booleanRulePaths(root)][0]!;
    expect(booleanPath).toBe('enabled');
    const boolRules = Array.from({ length: 10 }, (_, index) => ({ enabled: index === 0 }));
    const booleanOwners = booleanImplementations(new Set([booleanPath]), boolRules).get(booleanPath)!;
    expect([...booleanOwners]).toEqual(['L1']);
    expect(singleLevelBooleans(new Set([booleanPath]), boolRules)).toEqual(['enabled']);
    rejectEmptyGuard(singleLevelBooleans(new Set([booleanPath]), boolRules));
    rejectEmptyGuard(
      singleLevelBooleans(
        new Set([booleanPath]),
        boolRules.map(rule => ({ enabled: !rule.enabled })),
      ),
    );

    const literalRules = Array.from({ length: 10 }, (_, index) => ({ mode: index === 0 ? 'armed' : 'idle' }));
    const singleLiteralOwners = singleLevelLiterals(literalRulePaths(root), literalRules);
    expect(singleLiteralOwners).toEqual(['mode=armed (L1)']);
    rejectEmptyGuard(singleLiteralOwners);

    const sentinels = ruleSentinels(['src/sim/probe.ts'], root);
    expect(sentinels.map(item => [item.path, item.code])).toEqual([['amount', 'rules.amount === 0']]);
    rejectEmptyGuard(sentinels);

    const literalHooks = new Map<string, Set<string>>();
    const hooks = levelHookImplementations(root, literalHooks);
    expect([...hooks.get('drive')!]).toEqual(['L1']);
    expect([...literalHooks.get('drive(point)="respawn"')!]).toEqual(['L1']);
    rejectEmptyGuard(hooks.get('drive')!.size === 1 ? ['drive'] : []);
    rejectEmptyGuard(literalHooks.get('drive(point)="respawn"')!.size === 1 ? ['drive(point)="respawn"'] : []);
  });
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
      function wrapper() { return rules.amount; }
      const holder = { get() { return rules.amount; } };
      if (wrapper() === 0 || holder.get() === 0) console.log('wrappers');
    `,
    );
    expect(ruleSentinels(['src/sim/probe.ts'], root).map(item => item.path)).toEqual(Array(9).fill('amount'));
    write(
      'src/sim/probe.ts',
      `
      import type { LevelRules } from './level/levelRules';
      declare const rules: LevelRules;
      const a = rules.modes ? 1 : 0;
      const b = rules.modes && 1;
      const c = rules.modes || 0;
      while (rules.modes) break;
      for (; rules.modes;) break;
      const d = rules.modes?.choice;
    `,
    );
    const matches = ruleSentinels(['src/sim/probe.ts'], root, new Set(['modes']));
    expect(matches.map(item => item.code)).toEqual(Array(5).fill('rules.modes'));
  });
});
