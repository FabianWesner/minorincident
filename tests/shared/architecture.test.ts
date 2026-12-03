// Architecture contract: the deterministic sim (src/sim) is shared by the browser, bots, replays and every test.
// It must stay free of renderer/DOM code and unseeded randomness. The packages of src (src/<pkg>, and src/sim/<pkg>
// inside the sim) form a layered graph without value-import cycles (tests/helpers/packageGraph.ts).
import { expect, test } from 'vitest';
import ts from 'typescript';
import { ESLint } from 'eslint';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  booleanImplementations,
  booleanRulePaths,
  levelHookImplementations,
  literalRulePaths,
} from '../helpers/levelPolicyImplementations';
import { ruleSentinels } from '../helpers/ruleSentinels';
import { describeCycle, packageCycles, packageGraph, packageOf, srcImportEdges, type ImportEdge } from '../helpers/packageGraph';

import { level1Rules } from '../../src/levels/L1/rules';
import { level2Rules } from '../../src/levels/L2/rules';
import { level3Rules } from '../../src/levels/L3/rules';
import { level4Rules } from '../../src/levels/L4/rules';
import { level5Rules } from '../../src/levels/L5/rules';
import { level6Rules } from '../../src/levels/L6/rules';
import { level7Rules } from '../../src/levels/L7/rules';
import { level8Rules } from '../../src/levels/L8/rules';
import { level9Rules } from '../../src/levels/L9/rules';
import { level10Rules } from '../../src/levels/L10/rules';
import { levelOnePresentation } from '../../src/levels/L1/presentation';
import { levelTwoPresentation } from '../../src/levels/L2/presentation';
import { levelThreePresentation } from '../../src/levels/L3/presentation';
import { levelFourPresentation } from '../../src/levels/L4/presentation';
import { levelFivePresentation } from '../../src/levels/L5/presentation';
import { levelSixPresentation } from '../../src/levels/L6/presentation';
import { levelSevenPresentation } from '../../src/levels/L7/presentation';
import { levelEightPresentation } from '../../src/levels/L8/presentation';
import { levelNinePresentation } from '../../src/levels/L9/presentation';
import { levelTenPresentation } from '../../src/levels/L10/presentation';
import { defaultViewConfig, type LevelViewConfig } from '../../src/presentation/levelViewConfig';
import type { LevelPresentation } from '../../src/presentation/levelPresentation';

const registeredRules = [
  level1Rules,
  level2Rules,
  level3Rules,
  level4Rules,
  level5Rules,
  level6Rules,
  level7Rules,
  level8Rules,
  level9Rules,
  level10Rules,
];

const registeredPresentations: readonly LevelPresentation[] = [
  levelOnePresentation, levelTwoPresentation, levelThreePresentation, levelFourPresentation, levelFivePresentation,
  levelSixPresentation, levelSevenPresentation, levelEightPresentation, levelNinePresentation, levelTenPresentation,
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
}

test('the sim import graph never reaches renderer, UI, debug or DOM code (Three math, synchronous save codecs and Rapier)', () => {
  const seen = new Set<string>();
  const saveCodecs = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
  const mathClasses = new Set(['Vector2', 'Vector3', 'Quaternion', 'Euler', 'Matrix3', 'Matrix4', 'Box3', 'Sphere', 'Ray', 'MathUtils']);
  function visit(file: string): void {
    file = resolve(file);
    if (seen.has(file)) return;
    seen.add(file);
    expect(file).not.toMatch(/\/src\/(render|ui|debug)\//);
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function walk(node: ts.Node): void {
      let path: string | undefined;
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        path = node.moduleSpecifier.text;
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0]))
        path = node.arguments[0].text;
      if (path) {
        if (path.startsWith('.')) {
          // Shared validated anchor/asset tables are plain JSON, not executable
          // imports. Parse them; keep traversing every TypeScript dependency.
          if (path.endsWith('.json')) JSON.parse(readFileSync(resolve(dirname(file), path), 'utf8'));
          else visit(resolve(dirname(file), path.endsWith('.ts') ? path : `${path}.ts`));
        } else if (path === 'three' || path === 'three/addons/libs/fflate.module.js') {
          // The existing MIT save codec uses only synchronous bytes/string APIs
          // (gzip mtime:0). No worker or asynchronous fflate exports enter sim.
          const allowed = path === 'three' ? mathClasses : saveCodecs;
          if (path !== 'three') expect(file).toBe(resolve('src/sim/progression/Save.ts'));
          expect(
            ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            for (const item of node.importClause.namedBindings.elements)
              expect(allowed.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else if (path === 'three/addons/libs/fflate.module.js') {
          // The accepted save codec uses deterministic synchronous compression;
          // worker, stream and browser adapters remain outside the sim graph.
          expect(
            ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            const synchronous = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
            for (const item of node.importClause.namedBindings.elements)
              expect(synchronous.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else expect(path).toBe('@dimforge/rapier3d-compat');
      }
      ts.forEachChild(node, walk);
    }
    walk(source);
  }
  files('src/sim').forEach(visit);
  expect(seen.size).toBeGreaterThan(5);
});

test('lint rejects unseeded randomness, DOM and renderer imports in the sim', async () => {
  const eslint = new ESLint();
  for (const code of ['Math.random();', 'window.alert("x");', 'document.title;', 'import "three/webgpu";', 'import "../render/View";']) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/probe.ts' });
    expect(result.errorCount, code).toBeGreaterThan(0);
  }
});

test('no value-import cycle between packages', () => {
  const graph = packageGraph(srcImportEdges());
  const cycles = packageCycles(graph).map(cycle => [`cycle: ${cycle.join(', ')}`, ...describeCycle(graph, cycle)].join('\n'));
  expect(cycles, 'move the shared piece to the lower package (or a new one below both), never a re-export shim').toEqual([]);
});

/** Edges no package may have: [from package, to package, which imports count, why]. */
const forbiddenEdges: [RegExp, RegExp, 'all' | 'value', string][] = [
  [/^sim\//, /^(render|ui|audio)$/, 'all', 'the sim is headless: views read it, never the reverse'],
  [/^data$/, /^sim\//, 'value', 'data tables sit below the sim (type references only)'],
  [/./, /^tests$/, 'value', 'shipped code never imports test code'],
];
test('no forbidden package edge (sim to views, data to sim, src to tests)', () => {
  const offenders = (edges: ImportEdge[]) =>
    edges.filter(edge => {
      const from = packageOf(edge.from),
        to = packageOf(edge.to);
      return forbiddenEdges.some(([a, b, kind]) => a.test(from) && b.test(to) && (kind === 'all' || !edge.typeOnly));
    });
  const found = offenders(srcImportEdges(process.cwd(), true));
  expect(found.map(edge => `${edge.from}:${edge.line} → ${edge.to}`)).toEqual([]);
});

/** Exceptions cover rule leaves, individual enum values and methods together. */
const singleLevelAllowlist: Record<string, string> = {
  'rules.props.wire': 'L4 wire supplies obstacle geometry and appearance data for authored props.',
  'rules.mega.arena': 'L10 arena supplies an authored anchor, radius and state for the pursuit region.',
  'rules.mega.arena.radiusM': 'The arena radius is authored geometry used by the shared pursuit calculation.',
  'rules.allies.restingDeck': 'L3 resting deck supplies the bounds and positions of authored resting spots.',
  'rules.civilians.enclosureActivity': 'L8 enclosure activity supplies authored waypoint and facing data.',
  'rules.director.spawnQuotas': 'L10 spawn quotas supply regional roster and population limits.',
  'rules.companion.contactYieldTicks': 'L5 seam: companion yields after rejected contact to keep its escort route clear.',
  'rules.perception.concealedSightM': 'L10 seam: concealing vegetation restricts infected sight in the cure complex.',
  'rules.infected.sprinterEvery': 'L3 seam: the encounter roster alternates runners with periodic sprinters.',
  'rules.mega.profile.trail': 'L10 seam: armoured pursuit uses a respawning trail behind the courier.',
  'rules.companion.brakeResponse': 'L7 seam: companion braking uses motion limits for convoy pacing.',
  'rules.damage.courierMelee': 'L1 seam: tutorial courier melee replaces roster values with tutorial tuning.',
  'rules.props.serviceGate': 'Nullable archetype matching compares against the catalog value; it does not select a level behavior.',
  'rules.followers.briskSwayM': 'Zero is the authored no-sway amplitude; the same numeric data is used by the shared motion calculation.',
  'rules.followers.swayM': 'Zero is the authored no-sway amplitude; the same numeric data is used by the shared motion calculation.',
  'rules.mega.profile.armour': 'Mega armour parameters are profile data; damage consumes the optional armour phase and values as one authored profile.',
  'rules.mega.profile.entryBehindM':
    'A zero-radius offscreen-entry circle has no circumference to search; roaming introductions keep their authored graph point instead of relocating onto an offscreen courier.',
  'hooks.layout.finalizeDistrict':
    'L10 farm landscape and solid marking must run after district decor joins and before the layout is decayed and baked.',
  'hooks.layout.decor.placements(districtId)':
    'DistrictId keys authored placement data in the layout pipeline; packages decorate their own districts rather than selecting runtime behavior modes.',
};

const singleWriterAllowlist: Record<string, string> = {};

/** Remaining view exceptions share one ratchet across flags and methods. */
const singleViewAllowlist: Record<string, string> = {
  'view.crowd.humanCorpseDetail': 'L4 couples corpse fidelity, downed figures and low-tier detail budgets; splitting these needs a measured multi-budget policy.',
  'view.loading.cooperativeLoad': 'L8 live handover couples shader compilation, upload slicing and shadow warming; decomposition needs a measured load policy.',
  'presentation.courier.crash': 'L9 crash coordinates aim, carried models and action indicators across forced poses; extraction needs a staged-action API.',
  'presentation.story.ending': 'L10 ending coordinates paused credits, HUD and health bars across update loops; extraction needs a unified UI lifecycle.',
};

function levelSystemWriters(): Map<string, Set<string>> {
  const writers = new Map<string, Set<string>>();
  const unwrap = (node: ts.Expression): ts.Expression =>
    ts.isNonNullExpression(node) || ts.isAsExpression(node) || ts.isTypeAssertionExpression(node) || ts.isParenthesizedExpression(node)
      ? unwrap(node.expression)
      : node;
  const chain = (node: ts.Expression): string[] => {
    node = unwrap(node);
    if (ts.isIdentifier(node)) return [node.text];
    if (ts.isPropertyAccessExpression(node)) return [...chain(node.expression), node.name.text];
    return [];
  };
  const levelFiles = files('src/levels');
  for (const file of levelFiles) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const add = (expression: ts.Expression) => {
      const parts = chain(expression),
        root = parts.indexOf('world');
      const base = parts[root + 1] === 'systems' || parts[root + 1] === 'solids' ? parts[root + 1] : undefined;
      if (!base || parts[root + 2] === undefined) return;
      const field = base === 'systems' ? parts[root + 3] : parts[root + 2];
      if (!field || parts.length - root < (base === 'systems' ? 5 : 4)) return;
      const path = base === 'systems' ? `${base}.${parts[root + 2]}.${field}` : `${base}.${field}`;
      const owners = writers.get(path) ?? new Set<string>();
      owners.add(level);
      writers.set(path, owners);
    };
    function walk(node: ts.Node): void {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      )
        add(node.left as ts.Expression);
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(unwrap(node.expression)) &&
        ['set', 'add'].includes((unwrap(node.expression) as ts.PropertyAccessExpression).name.text)
      )
        add((unwrap(node.expression) as ts.PropertyAccessExpression).expression);
      ts.forEachChild(node, walk);
    }
    walk(source);
  }
  return writers;
}

function assertPolicyAllowlist(): void {
  expect(
    Object.values(singleLevelAllowlist).every(reason => reason.length > 20 && !reason.includes('\n')),
    'each exception needs a one-line justification',
  ).toBe(true);
}

test('single-level writers of public world systems fields stay on the shared allowlist', () => {
  const singleWriter = [...levelSystemWriters()]
    .filter(([, owners]) => owners.size === 1)
    .map(([field]) => field)
    .sort();
  expect(
    singleWriter.filter(field => !singleWriterAllowlist[field]),
    `single-level world system writers: ${singleWriter.join(', ')}`,
  ).toEqual([]);
});

/** Count both polarities: inverting a one-level switch must not evade the guard. */
function singleLevelBooleanRules(): string[] {
  const booleanPaths = booleanRulePaths();
  const enabled = booleanImplementations(booleanPaths, registeredRules);
  const disabled = booleanImplementations(booleanPaths, registeredRules, false);
  return [...booleanPaths].filter(path => enabled.get(path)?.size === 1 || disabled.get(path)?.size === 1).sort();
}

function flattenedBooleans(value: unknown, prefix = '', output = new Map<string, boolean>()): Map<string, boolean> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'boolean') output.set(path, child);
    else flattenedBooleans(child, path, output);
  }
  return output;
}

function flattenedCallables(value: unknown, prefix = '', output = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'function') output.add(path);
    else if (child && typeof child === 'object') flattenedCallables(child, path, output);
  }
  return output;
}

function singleLevelViewFlags(): string[] {
  const paths = [...booleanRulePaths(process.cwd(), 'src/presentation/levelViewConfig.ts', 'LevelViewConfig')];
  return paths.filter(path => {
    const counts = [false, true].map(expected => registeredPresentations.filter(presentation => {
      const merged = Object.fromEntries(Object.entries(defaultViewConfig).map(([group, defaults]) => [
        group, { ...defaults, ...(presentation.config?.[group as keyof LevelViewConfig] ?? {}) },
      ]));
      return flattenedBooleans(merged).get(path) === expected;
    }).length);
    return counts.includes(1);
  }).sort();
}

function singleLevelPresentationMethods(): string[] {
  const counts = new Map<string, number>();
  for (const presentation of registeredPresentations)
    for (const method of flattenedCallables(presentation)) counts.set(method, (counts.get(method) ?? 0) + 1);
  return [...counts].filter(([, count]) => count === 1).map(([path]) => path).sort();
}

/** Every declared presentation method must have a discovered implementation. */
function presentationContractMethods(): string[] {
  const file = 'src/presentation/levelPresentation.ts';
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const interfaces = new Map(source.statements.filter(ts.isInterfaceDeclaration).map(node => [node.name.text, node]));
  const root = interfaces.get('LevelPresentation')!;
  return root.members.flatMap(group => {
    if (!ts.isPropertySignature(group) || !group.name || !ts.isIdentifier(group.name) || group.name.text === 'config') return [];
    if (!group.type || !ts.isTypeReferenceNode(group.type) || !ts.isIdentifier(group.type.typeName)) throw new Error('Unsupported presentation group');
    const contract = interfaces.get(group.type.typeName.text);
    if (!contract) throw new Error(`Missing presentation contract ${group.type.typeName.text}`);
    return contract.members.map(member => {
      if (!ts.isMethodSignature(member) || !ts.isIdentifier(member.name)) throw new Error('Unsupported presentation member');
      return `${group.name!.getText(source)}.${member.name.text}`;
    });
  });
}

test('one-level boolean LevelRules fields are eliminated (short justified allowlist only)', () => {
  const singleLevel = singleLevelBooleanRules();
  assertPolicyAllowlist();
  expect(
    singleLevel.filter(path => !singleLevelAllowlist[`rules.${path}`]),
    `single-level boolean rules: ${singleLevel.join(', ')}`,
  ).toEqual([]);
  assertLiteralRules();
  assertSentinelRules();
});

test('one-level LevelViewConfig booleans are ratcheted (short justified allowlist only)', () => {
  const singleLevel = singleLevelViewFlags();
  const methods = singleLevelPresentationMethods();
  const actual = [...singleLevel.map(path => `view.${path}`), ...methods.map(path => `presentation.${path}`)].sort();
  expect(Object.keys(singleViewAllowlist).length, 'combined view allowlist cap').toBeLessThanOrEqual(4);
  expect(Object.values(singleViewAllowlist).every(reason => reason.length > 20 && !reason.includes('\n'))).toBe(true);
  expect(actual.filter(path => !singleViewAllowlist[path]), 'new single-level view exceptions').toEqual([]);
  expect(Object.keys(singleViewAllowlist).filter(path => !actual.includes(path)), 'remove resolved view exceptions').toEqual([]);
});

test('one-implementer LevelPresentation methods are ratcheted (short justified allowlist only)', () => {
  const singleLevel = singleLevelPresentationMethods();
  const discovered = new Set(registeredPresentations.flatMap(presentation => [...flattenedCallables(presentation)]));
  expect(presentationContractMethods().filter(path => !discovered.has(path)), 'presentation methods need implementations').toEqual([]);
  expect(singleLevel.filter(path => !singleViewAllowlist[`presentation.${path}`]), 'new single-implementer presentation methods').toEqual([]);
});
function valueAt(root: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((value, key) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined), root);
}

function assertLiteralRules(): void {
  const singletonValues: string[] = [];
  for (const [path, values] of literalRulePaths()) {
    for (const literal of values) {
      const [, raw] = literal.split(':', 2);
      const expected: unknown =
        literal === 'null' ? null : literal === 'undefined' ? undefined : literal.startsWith('string:') ? raw : Number(raw);
      const owners = registeredRules.flatMap((rule, index) => (Object.is(valueAt(rule, path), expected) ? [`L${index + 1}`] : []));
      if (owners.length === 1 && !singleLevelAllowlist[`rules.${path}=${String(expected)}`])
        singletonValues.push(`${path}=${String(expected)} (${owners[0]})`);
    }
  }
  expect.soft(singletonValues, 'one-level enum values count as switches; defaults count for every level').toEqual([]);
}

function assertSentinelRules(): void {
  const found = ruleSentinels(files('src').filter(path => !path.includes('/levels/')), process.cwd(), singleLevelNullableObjectPaths());
  const expected = [
    'companion.contactYieldTicks', 'perception.concealedSightM', 'infected.sprinterEvery',
    'mega.profile.trail', 'companion.brakeResponse', 'damage.courierMelee',
  ];
  expect(expected.filter(path => !found.some(item => item.path === path)), 'R7-2 scanner coverage proof').toEqual([]);
  const dataUses: Record<string, readonly string[]> = {
    'props.wire': ['src/render/InteractionView.ts:wire', 'src/sim/interact/Barricades.ts:!wire'],
    'mega.arena': ['src/sim/ai/MegaPursuit.ts:this.world.rules.mega.arena ?? undefined', 'src/sim/ai/MegaPursuit.ts:rule'],
    'mega.arena.radiusM': ['src/sim/ai/MegaPursuit.ts:leash !== null'],
    'allies.restingDeck': ['src/sim/outbreak/AllyTactics.ts:!deck'],
    'civilians.enclosureActivity': ['src/sim/outbreak/Outbreak.ts:!activities'],
    'director.spawnQuotas': ['src/sim/population/spawnQuotas.ts:!quotas'],
  };
  const offenders = found.filter(item => {
    const uses = dataUses[item.path];
    return uses ? !uses.includes(`${item.file}:${item.code}`) : !singleLevelAllowlist[`rules.${item.path}`];
  });
  expect.soft(offenders, 'sentinel branches on rules leaves are switches; exceptions share the policy allowlist').toEqual([]);
}

function singleLevelNullableObjectPaths(): Set<string> {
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

function assertLiteralHooks(): void {
  const values = new Map<string, Set<string>>();
  levelHookImplementations(process.cwd(), values);
  const singleLevel = [...values]
    .filter(([key, owners]) => owners.size === 1 && !singleLevelAllowlist[`hooks.${key.split('=')[0]}`])
    .map(([key, owners]) => `${key} (${[...owners].join(', ')})`);
  expect.soft(singleLevel, 'literal hook arguments need at least two meaningful implementing levels per value').toEqual([]);
}

/** Strategies are explicit, bounded behavior contracts; arbitrary imported interfaces must still be inspected. */
function assertStrategyContract(name: string, contract: ts.SourceFile, contractFile: string): ts.InterfaceDeclaration {
  const binding = contract.statements
    .filter(ts.isImportDeclaration)
    .find(
      statement =>
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(item => item.name.text === name),
    );
  expect(binding, `explicit strategy import for ${name}`).toBeDefined();
  const module = (binding!.moduleSpecifier as ts.StringLiteral).text;
  const file = resolve(dirname(contractFile), module + '.ts');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const strategy = source.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === name) as ts.InterfaceDeclaration;
  expect(strategy && ts.getJSDocTags(strategy).some(tag => tag.tagName.text === 'levelStrategy'), name).toBe(true);
  expect(strategy.members.length, `${name} declares behavior`).toBeGreaterThan(0);
  expect(strategy.members.every(ts.isMethodSignature), `${name} supplies behavior rather than flags`).toBe(true);
  expect(strategy.heritageClauses ?? [], `${name} declares its methods explicitly`).toEqual([]);
  return strategy;
}

test('one-level LevelSimHooks and strategy methods are eliminated (short justified allowlist only)', () => {
  const contractFile = 'src/sim/level/level.ts';
  const contract = ts.createSourceFile(contractFile, readFileSync(contractFile, 'utf8'), ts.ScriptTarget.Latest, true);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  for (const statement of contract.statements) if (ts.isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);

  const members = new Set<string>();
  const strategies = new Set<string>();
  function collect(type: ts.TypeNode | undefined, path: string, seen = new Set<string>()): void {
    if (!type) return;
    if (ts.isTypeLiteralNode(type)) {
      for (const member of type.members) {
        if (!('name' in member) || !member.name || !ts.isIdentifier(member.name)) continue;
        const memberPath = `${path}.${member.name.text}`;
        if (ts.isPropertySignature(member)) collect(member.type, memberPath, seen);
        else {
          members.add(memberPath);
        }
      }
    } else if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
      const name = type.typeName.text;
      if (seen.has(name)) return;
      const declaration = interfaces.get(name);
      if (declaration) {
        const next = new Set(seen).add(name);
        for (const member of declaration.members)
          if ('name' in member && member.name && ts.isIdentifier(member.name)) {
            const memberPath = `${path}.${member.name.text}`;
            if (ts.isPropertySignature(member)) collect(member.type, memberPath, next);
            else {
              members.add(memberPath);
            }
          }
      } else {
        const declaration = assertStrategyContract(name, contract, contractFile);
        strategies.add(path);
        for (const member of declaration.members) {
          if (!ts.isMethodSignature(member) || !ts.isIdentifier(member.name)) continue;
          const method = `${path}.${member.name.text}`;
          members.add(method);
        }
      }
    } else {
      expect(ts.isFunctionTypeNode(type), `inspect every callable in ${path}; unsupported contract shapes cannot hide methods`).toBe(true);
      members.add(path);
    }
  }
  const root = interfaces.get('LevelSimHooks');
  expect(root, 'LevelSimHooks interface exists').toBeDefined();
  for (const member of root!.members)
    if (ts.isPropertySignature(member) && member.name && ts.isIdentifier(member.name))
      collect(member.type, member.name.text, new Set(['LevelSimHooks']));
    else if (ts.isMethodSignature(member) && ts.isIdentifier(member.name)) {
      members.add(member.name.text);
    }

  assertLiteralHooks();
  const implementations = levelHookImplementations();
  const singleLevel = [...members].filter(member => implementations.get(member)?.size === 1);
  expect(
    [...members].filter(member => !implementations.has(member)),
    'every contract member must have a discovered implementation; aliases must not silently lower the count',
  ).toEqual([]);
  const baseline = JSON.parse(readFileSync('tests/fixtures/level-hook-count.json', 'utf8')) as { maximum: number; target: number };
  expect(members.size, 'the scanner must count callable contract members').toBeGreaterThan(0);
  expect(baseline.target).toBe(0);
  expect(baseline.maximum).toBeLessThanOrEqual(5);
  assertPolicyAllowlist();
  expect(
    singleLevel.filter(path => !singleLevelAllowlist[`hooks.${path}`]),
    `single-level hook methods: ${singleLevel.sort().join(', ')}`,
  ).toEqual([]);
  expect(singleLevel.filter(path => !singleLevelAllowlist[`hooks.${path}`]).length).toBeLessThanOrEqual(baseline.maximum);
  for (const strategy of strategies) {
    const methods = [...implementations].filter(([method]) => method.startsWith(`${strategy}.`));
    const levels = new Set(methods.flatMap(([, owners]) => [...owners]));
    expect(levels.size, `${strategy} needs at least two implementing levels`).toBeGreaterThanOrEqual(2);
    for (const [method, owners] of methods)
      expect([...owners].sort(), `${method} must be supplied by every implementer of its strategy`).toEqual([...levels].sort());
  }
});
