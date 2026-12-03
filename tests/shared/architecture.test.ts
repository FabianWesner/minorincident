// Architecture contract: the deterministic sim (src/sim) is shared by the browser, bots, replays and every test.
// It must stay free of renderer/DOM code and unseeded randomness. The packages of src (src/<pkg>, and src/sim/<pkg>
// inside the sim) form a layered graph without value-import cycles (tests/helpers/packageGraph.ts).
import { expect, test } from 'vitest';
import ts from 'typescript';

import { ESLint } from 'eslint';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  booleanRulePaths,
  levelHookImplementations,
  literalRulePaths,
  singleLevelBooleans,
  singleLevelLiterals,
} from '../helpers/levelPolicyImplementations';
import { ruleSentinels } from '../helpers/ruleSentinels';
import { entityFieldWriters, undeclaredEntityFields } from '../helpers/entityFieldWriters';
import { architectureProgram, architectureSourceFile } from '../helpers/architectureProgram';
import { levelSeams } from '../../src/sim/level/seams';
import { describeCycle, forbiddenImportEdges, packageCycles, packageGraph, srcImportEdges, type ImportEdge } from '../helpers/packageGraph';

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
import { levelViewSeams } from '../../src/render/levelViewSeams';

// Resolve TypeScript's predicates once for the hot tree walks.
const {
  SymbolFlags,
  SyntaxKind,
  TypeFlags,
  forEachChild,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isExportDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignature,
  isNamedImports,
  isNonNullExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameter,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignature,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isStringLiteral,
  isTypeAssertionExpression,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
} = ts;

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
  levelOnePresentation,
  levelTwoPresentation,
  levelThreePresentation,
  levelFourPresentation,
  levelFivePresentation,
  levelSixPresentation,
  levelSevenPresentation,
  levelEightPresentation,
  levelNinePresentation,
  levelTenPresentation,
];

const fileLists = new Map<string, string[]>();
function files(dir: string): string[] {
  const cached = fileLists.get(dir);
  if (cached) return cached;
  const found = readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
  fileLists.set(dir, found);
  return found;
}

test('architecture guards share one memoized TypeScript program and parsed source files', () => {
  const program = architectureProgram();
  const source = architectureSourceFile('src/sim/level/levelRules.ts');
  expect(architectureProgram()).toBe(program);
  expect(source).toBe(program.getSourceFile(resolve('src/sim/level/levelRules.ts')));
});

function sharedSensesIdentity(methodName: 'hears' | 'tracks'): string {
  const file = resolve('src/sim/ai/infected/senses.ts');
  const source = architectureSourceFile(file);
  const declaration = source.statements
    .filter(isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(item => isIdentifier(item.name) && item.name.text === 'standardSenses');
  if (!declaration?.initializer || !isObjectLiteralExpression(declaration.initializer)) throw new Error('Missing standard senses defaults');
  const method = declaration.initializer.properties.find(
    item => isMethodDeclaration(item) && isIdentifier(item.name) && item.name.text === methodName,
  );
  if (!method) throw new Error(`Missing standard senses method ${methodName}`);
  return `${file}:${method.pos}`;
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
    const source = architectureSourceFile(file);
    function walk(node: ts.Node): void {
      let path: string | undefined;
      if ((isImportDeclaration(node) || isExportDeclaration(node)) && node.moduleSpecifier && isStringLiteral(node.moduleSpecifier))
        path = node.moduleSpecifier.text;
      if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword && isStringLiteral(node.arguments[0]))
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
            isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings)) {
            for (const item of node.importClause.namedBindings.elements)
              expect(allowed.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else if (path === 'three/addons/libs/fflate.module.js') {
          // The accepted save codec uses deterministic synchronous compression;
          // worker, stream and browser adapters remain outside the sim graph.
          expect(
            isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings)) {
            const synchronous = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
            for (const item of node.importClause.namedBindings.elements)
              expect(synchronous.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else expect(path).toBe('@dimforge/rapier3d-compat');
      }
      forEachChild(node, walk);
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

let importEdges: ImportEdge[] | undefined;
function architectureImportEdges(): ImportEdge[] {
  return (importEdges ??= srcImportEdges(process.cwd(), true));
}

test('no value-import cycle between packages', () => {
  const graph = packageGraph(architectureImportEdges().filter(edge => !edge.typeOnly));
  const cycles = packageCycles(graph).map(cycle => [`cycle: ${cycle.join(', ')}`, ...describeCycle(graph, cycle)].join('\n'));
  expect(cycles, 'move the shared piece to the lower package (or a new one below both), never a re-export shim').toEqual([]);
});

test('no forbidden package edge (sim to views, data to sim, src to tests)', () => {
  const found = forbiddenImportEdges(architectureImportEdges());
  expect(found.map(edge => `${edge.from}:${edge.line} → ${edge.to}`)).toEqual([]);
  const registrySearches = files('src')
    .filter(
      path => !path.includes('/levels/') && !path.endsWith('/sim/level/levelRegistry.ts') && !path.endsWith('/sim/progression/Campaign.ts'),
    )
    .flatMap(path =>
      [...readFileSync(path, 'utf8').matchAll(/levelPackages\s*\(\s*\)\s*\.\s*find\s*\(/g)].map(match => `${path}:${match.index}`),
    );
  expect(registrySearches, 'shared sim resolves level-owned data by the running level id').toEqual([]);
});

/** Exceptions cover rule leaves, individual enum values and methods together. */
const singleLevelAllowlist = Object.fromEntries(Object.entries(levelSeams.exceptions).map(([key, seam]) => [key, seam.reason]));

/** Remaining view exceptions share one ratchet across flags and methods. */
const singleViewAllowlist: Record<string, string> = Object.fromEntries(
  Object.entries(levelViewSeams).filter(([name]) => name.startsWith('presentation.')).map(([name, seam]) => [name, seam.reason]),
);

function levelSystemWriters(): Map<string, Set<string>> {
  const writers = new Map<string, Set<string>>();
  const unwrap = (node: ts.Expression): ts.Expression =>
    isNonNullExpression(node) || isAsExpression(node) || isTypeAssertionExpression(node) || isParenthesizedExpression(node)
      ? unwrap(node.expression)
      : node;
  const chain = (node: ts.Expression): string[] => {
    node = unwrap(node);
    if (isIdentifier(node)) return [node.text];
    if (isPropertyAccessExpression(node)) return [...chain(node.expression), node.name.text];
    return [];
  };
  const levelFiles = files('src/levels');
  for (const file of levelFiles) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const source = architectureSourceFile(file);
    const aliases = new Map<string, string[]>();
    function collectAliases(node: ts.Node): void {
      if (isVariableDeclaration(node) && isIdentifier(node.name) && node.initializer) {
        let parts = chain(node.initializer);
        if (parts[0] && aliases.has(parts[0])) parts = ['world', ...aliases.get(parts[0])!, ...parts.slice(1)];
        const root = parts.indexOf('world');
        if (root >= 0 && (parts[root + 1] === 'systems' || parts[root + 1] === 'solids'))
          aliases.set(node.name.text, parts.slice(root + 1));
      }
      forEachChild(node, collectAliases);
    }
    collectAliases(source);
    const add = (expression: ts.Expression) => {
      let parts = chain(expression);
      if (parts[0] && aliases.has(parts[0])) parts = ['world', ...aliases.get(parts[0])!, ...parts.slice(1)];
      const root = parts.indexOf('world');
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
        isBinaryExpression(node) &&
        node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= SyntaxKind.LastAssignment
      )
        add(node.left as ts.Expression);
      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(unwrap(node.expression)) &&
        ['set', 'add'].includes((unwrap(node.expression) as ts.PropertyAccessExpression).name.text)
      )
        add((unwrap(node.expression) as ts.PropertyAccessExpression).expression);
      forEachChild(node, walk);
    }
    walk(source);
  }
  return writers;
}

test('single-level entity component fields are declared', () => {
  const writers = entityFieldWriters(architectureProgram());
  expect(writers.size, 'scanner must discover existing fields').toBeGreaterThan(0);
  expect(undeclaredEntityFields(writers, levelSeams.entityFields)).toEqual([]);
  expect(Object.keys(levelSeams.entityFields).filter(field => !writers.has(field))).toEqual([]);
});

/** Resolve level owners for event subscriptions and public system/solid commands, including local aliases. */
function seamLevelLabels(levels: readonly number[]): string[] {
  return levels.map(level => `L${level}`).sort();
}

/** Boolean prepare/begin methods are veto points; inventory their emitted lifecycle event for catalogue coverage. */
function booleanPreparationEvents(): Map<string, Set<string>> {
  const methods = new Map<string, Set<string>>();
  for (const file of files('src/sim')) {
    const source = architectureSourceFile(file);
    function walk(node: ts.Node): void {
      if (
        isMethodDeclaration(node) &&
        node.name &&
        isIdentifier(node.name) &&
        /^(?:prepare|begin)[A-Z]/.test(node.name.text) &&
        node.type?.kind === SyntaxKind.BooleanKeyword
      ) {
        const emitted = new Set<string>();
        function visitBody(child: ts.Node): void {
          if (isCallExpression(child) && isPropertyAccessExpression(child.expression) && child.expression.name.text === 'emit') {
            const event = child.arguments[0];
            if (event && isObjectLiteralExpression(event))
              for (const property of event.properties)
                if (isPropertyAssignment(property) && property.name.getText(source) === 'type' && isStringLiteral(property.initializer)) {
                  emitted.add(property.initializer.text);
                }
          }
          forEachChild(child, visitBody);
        }
        if (node.body) visitBody(node.body);
        methods.set(node.name.text, emitted);
      }
      forEachChild(node, walk);
    }
    walk(source);
  }
  return methods;
}

function levelSeamOwners(): { events: Map<string, Set<string>>; commands: Map<string, Set<string>>; vetoEvents: Set<string> } {
  const events = new Map<string, Set<string>>(),
    commands = new Map<string, Set<string>>(),
    vetoEvents = new Set<string>();
  const levelFiles = files('src/levels');
  const add = (map: Map<string, Set<string>>, key: string, level: string) => {
    const owners = map.get(key) ?? new Set<string>();
    owners.add(level);
    map.set(key, owners);
  };
  for (const file of levelFiles) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const source = architectureSourceFile(file);
    const aliases = new Map<string, string>();
    const chain = (node: ts.Expression): string[] => {
      if (isNonNullExpression(node) || isAsExpression(node) || isParenthesizedExpression(node)) return chain(node.expression);
      if (isIdentifier(node)) return [node.text];
      if (isPropertyAccessExpression(node)) return [...chain(node.expression), node.name.text];
      return [];
    };
    function collectAliases(node: ts.Node): void {
      if (isVariableDeclaration(node) && isIdentifier(node.name) && node.initializer) {
        let parts = chain(node.initializer);
        if (parts[0] && aliases.has(parts[0])) parts = ['world', ...aliases.get(parts[0])!.split('.'), ...parts.slice(1)];
        const world = parts.indexOf('world');
        if (world >= 0 && (parts[world + 1] === 'systems' || parts[world + 1] === 'solids'))
          aliases.set(node.name.text, parts.slice(world + 1).join('.'));
      }
      forEachChild(node, collectAliases);
    }
    collectAliases(source);
    function walk(node: ts.Node): void {
      if (isCallExpression(node) && isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text,
          receiver = chain(node.expression.expression);
        const event = node.arguments[0];
        if (method === 'on' && event && isStringLiteral(event) && typeof event.text === 'string') {
          add(events, event.text, ownerLevel);
          const handler = node.arguments[1];
          if (handler && /\.(?:hold\w*|complete\w*|reject\w*|override\w*|use\w*)\s*\(/.test(handler.getText(source)))
            vetoEvents.add(event.text);
        }
        const root = receiver.indexOf('world');
        const aliasedRoot = aliases.get(receiver[0]);
        const alias = aliasedRoot ? [...aliasedRoot.split('.'), ...receiver.slice(1)] : undefined;
        const mission = receiver.includes('mission') ? ['systems', 'missions'] : undefined;
        const path = root >= 0 ? receiver.slice(root + 1) : (alias ?? mission);
        const base = path?.[0];
        if (path && base && (base === 'systems' || base === 'solids')) {
          const owner = base === 'systems' ? path.slice(1).join('.') : path.join('.');
          add(commands, `${owner}.${method}`, ownerLevel);
        }
      }
      forEachChild(node, walk);
    }
    walk(source);
  }
  return { events, commands, vetoEvents };
}

test('declared level seams are discovered on their real events and public commands', () => {
  const discovered = levelSeamOwners();
  for (const [kind, entries] of Object.entries(levelSeams))
    for (const [name, seam] of Object.entries(entries)) {
      expect(seam.reason.trim().length, `${kind}.${name} reason`).toBeGreaterThan(20);
      expect(seam.reason, `${kind}.${name} reason is one line`).not.toMatch(/[\r\n]/);
      expect(
        seam.levels.every((level: number) => Number.isInteger(level) && level >= 1 && level <= 10),
        `${kind}.${name} owners are level ids`,
      ).toBe(true);
    }
  for (const [event, seam] of Object.entries(levelSeams.events))
    expect([...(discovered.events.get(event) ?? [])].sort(), `${event} subscribers`).toEqual(seamLevelLabels(seam.levels));
  for (const [method, events] of booleanPreparationEvents()) {
    expect(events.size, `${method} emits a named seam event`).toBeGreaterThan(0);
    expect(
      [...events].filter(event => !Object.hasOwn(levelSeams.events, event)),
      `${method} event is catalogued`,
    ).toEqual([]);
  }
  expect([...discovered.vetoEvents].filter(event => !Object.hasOwn(levelSeams.events, event)).sort(), 'undeclared veto events').toEqual([]);
  for (const [command, seam] of Object.entries(levelSeams.commands))
    expect([...(discovered.commands.get(command) ?? [])].sort(), `${command} callers`).toEqual(seamLevelLabels(seam.levels));
  const commandSeams = [...discovered.commands]
    .filter(
      ([name, owners]) =>
        owners.size === 1 && /\.(?:set|clear|build|wait|prepare|begin|hold|complete|reject|override|use|reset|configure|release)[A-Z]/.test(name),
    )
    .map(([name]) => name)
    .sort();
  expect(commandSeams, 'every one-caller setter and command is declared').toEqual(Object.keys(levelSeams.commands).sort());
});

function assertPolicyAllowlist(): void {
  expect(
    Object.values(singleLevelAllowlist).every(reason => reason.length > 20 && !reason.includes('\n')),
    'each exception needs a one-line justification',
  ).toBe(true);
}

test('single-level writers of public world systems fields stay on the shared allowlist', () => {
  const writers = levelSystemWriters();
  const singleWriter = [...writers]
    .filter(([, owners]) => owners.size === 1)
    .map(([field]) => field)
    .sort();
  expect(
    singleWriter.filter(field => !Object.hasOwn(levelSeams.fields, field)),
    `single-level world system writers: ${singleWriter.map(field => `${field} (${[...(writers.get(field) ?? [])].join()})`).join(', ')}`,
  ).toEqual([]);
  for (const [field, seam] of Object.entries(levelSeams.fields))
    expect([...(writers.get(field) ?? [])].sort(), `${field} field owners`).toEqual(seamLevelLabels(seam.levels));
});

function singleLevelBooleanRules(): string[] {
  return singleLevelBooleans(booleanRulePaths(), registeredRules);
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
  const views = registeredPresentations.map(presentation => {
    const merged = Object.fromEntries(
      Object.entries(defaultViewConfig).map(([group, defaults]) => [
        group,
        { ...defaults, ...(presentation.config?.[group as keyof LevelViewConfig] ?? {}) },
      ]),
    );
    return flattenedBooleans(merged);
  });
  return paths
    .filter(path => {
      const counts = [false, true].map(expected => views.filter(view => view.get(path) === expected).length);
      return counts.includes(1);
    })
    .sort();
}

function singleLevelPresentationMethods(): string[] {
  const counts = new Map<string, number>();
  for (const presentation of registeredPresentations)
    for (const method of flattenedCallables(presentation)) counts.set(method, (counts.get(method) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count === 1)
    .map(([path]) => path)
    .sort();
}

/** Every declared presentation method must have a discovered implementation. */
function presentationContractMethods(): string[] {
  const file = 'src/presentation/levelPresentation.ts';
  const source = architectureSourceFile(file);
  const interfaces = new Map(source.statements.filter(isInterfaceDeclaration).map(node => [node.name.text, node]));
  const root = interfaces.get('LevelPresentation')!;
  return root.members.flatMap(group => {
    if (!isPropertySignature(group) || !group.name || !isIdentifier(group.name) || group.name.text === 'config') return [];
    if (!group.type || !isTypeReferenceNode(group.type) || !isIdentifier(group.type.typeName))
      throw new Error('Unsupported presentation group');
    const contract = interfaces.get(group.type.typeName.text);
    if (!contract) throw new Error(`Missing presentation contract ${group.type.typeName.text}`);
    return contract.members.map(member => {
      if (!isMethodSignature(member) || !isIdentifier(member.name)) throw new Error('Unsupported presentation member');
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
  expect(Object.values(singleViewAllowlist).every(reason => reason.length > 20 && !reason.includes('\n'))).toBe(true);
  expect(
    actual.filter(path => !singleViewAllowlist[path]),
    'new single-level view exceptions',
  ).toEqual([]);
  expect(
    Object.keys(singleViewAllowlist).filter(path => !actual.includes(path)),
    'remove resolved view exceptions',
  ).toEqual([]);
});

test('one-implementer LevelPresentation methods are ratcheted (short justified allowlist only)', () => {
  const singleLevel = singleLevelPresentationMethods();
  const discovered = new Set(registeredPresentations.flatMap(presentation => [...flattenedCallables(presentation)]));
  expect(
    presentationContractMethods().filter(path => !discovered.has(path)),
    'presentation methods need implementations',
  ).toEqual([]);
  expect(
    singleLevel.filter(path => !singleViewAllowlist[`presentation.${path}`]),
    'new single-implementer presentation methods',
  ).toEqual([]);
});

test('one-caller LevelViewHost commands are declared view seams', () => {
  expect(
    Object.values(levelViewSeams).every(seam => seam.reason.length > 20 && !seam.reason.includes('\n')),
    'view seam entries need a one-line reason',
  ).toBe(true);
  const contractFile = 'src/render/levelView.ts';
  const source = architectureSourceFile(contractFile);
  const contract = source.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelViewHost');
  expect(contract, 'LevelViewHost interface exists').toBeDefined();
  const commands = (contract as ts.InterfaceDeclaration).members.flatMap(member =>
    isMethodSignature(member) && member.name && isIdentifier(member.name) ? [member.name.text] : [],
  );
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const hostDeclaration = program
    .getSourceFile(resolve(contractFile))
    ?.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelViewHost');
  expect(hostDeclaration).toBeDefined();
  const hostType = checker.getTypeAtLocation(hostDeclaration!);
  const owners = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const sourceFile = program.getSourceFile(resolve(file));
    expect(sourceFile, `${file} belongs to the TypeScript program`).toBeDefined();
    function record(command: string): void {
      if (!commands.includes(command)) return;
      const users = owners.get(command) ?? new Set<string>();
      users.add(ownerLevel);
      owners.set(command, users);
    }
    function findCalls(node: ts.Node): void {
      if (
        isPropertyAccessExpression(node) &&
        !(checker.getTypeAtLocation(node.expression).flags & TypeFlags.Any) &&
        checker.isTypeAssignableTo(checker.getTypeAtLocation(node.expression), hostType)
      ) {
        record(node.name.text);
      }
      if (
        isElementAccessExpression(node) &&
        !(checker.getTypeAtLocation(node.expression).flags & TypeFlags.Any) &&
        checker.isTypeAssignableTo(checker.getTypeAtLocation(node.expression), hostType)
      ) {
        const key = checker.getTypeAtLocation(node.argumentExpression);
        expect(key.isStringLiteral(), `computed host command must resolve to a literal in ${file}`).toBe(true);
        if (key.isStringLiteral()) record(key.value);
      }
      if ((isVariableDeclaration(node) || isParameter(node)) && isObjectBindingPattern(node.name)) {
        const source = node.initializer ? checker.getTypeAtLocation(node.initializer) : checker.getTypeAtLocation(node);
        if (!(source.flags & TypeFlags.Any) && checker.isTypeAssignableTo(source, hostType))
          for (const element of node.name.elements) {
            const name = element.propertyName ?? element.name;
            if (isIdentifier(name) || isStringLiteral(name)) record(name.text);
          }
      }
      forEachChild(node, findCalls);
    }
    findCalls(sourceFile!);
  }
  const singleCallers = [...owners]
    .filter(([, levels]) => levels.size === 1)
    .map(([name]) => `LevelViewHost.${name}`)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelViewHost.'))
    .sort();
  expect(declared, 'view command catalogue matches every one-caller command').toEqual(singleCallers);
  for (const name of declared) {
    const owner = [...owners.get(name.slice('LevelViewHost.'.length))!][0];
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual([Number(owner.slice(1))]);
  }
});

test('one-caller commands exposed by LevelViewHost services are declared view seams', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const hostFile = architectureSourceFile('src/render/levelView.ts');
  const host = hostFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelViewHost')!;
  const hostType = checker.getTypeAtLocation(host);
  const services = checker.getPropertiesOfType(hostType).flatMap(property => {
    const signature = checker.getTypeOfSymbolAtLocation(property, host).getCallSignatures()[0];
    if (!signature) return [];
    const type = checker.getNonNullableType(checker.getReturnTypeOfSignature(signature));
    const name = type.symbol?.getName();
    return name && type.symbol?.declarations?.some(decl => isClassDeclaration(decl)) ? [{ name, type }] : [];
  });
  const owners = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && isPropertyAccessExpression(node.expression)) {
        const signature = checker.getResolvedSignature(node);
        const result = signature && checker.typeToString(checker.getReturnTypeOfSignature(signature));
        if (!/^(set|present|show|prewarm)/.test(node.expression.name.text) && result !== 'void' && result !== 'Promise<void>') {
          forEachChild(node, visit);
          return;
        }
        const receiver = checker.getNonNullableType(checker.getTypeAtLocation(node.expression.expression));
        for (const service of services) {
          if (
            receiver.flags & TypeFlags.Any ||
            !checker.getPropertyOfType(service.type, node.expression.name.text) ||
            !checker.isTypeAssignableTo(receiver, service.type)
          )
            continue;
          const name = `${service.name}.${node.expression.name.text}`;
          const levels = owners.get(name) ?? new Set<string>();
          levels.add(level!);
          owners.set(name, levels);
        }
      }
      forEachChild(node, visit);
    }
    visit(program.getSourceFile(resolve(file))!);
  }
  const actual = [...owners]
    .filter(([, levels]) => levels.size === 1)
    .map(([name]) => name)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => services.some(service => name.startsWith(`${service.name}.`)))
    .sort();
  expect(declared, 'one-caller view service commands match the catalogue').toEqual(actual);
  for (const name of declared)
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(
      [...owners.get(name)!].map(owner => Number(owner.slice(1))),
    );
});

function viewImplementation(checker: ts.TypeChecker, value: ts.Node): ts.Node {
  let implementation = value;
  const visited = new Set<ts.Node>();
  while (!visited.has(implementation)) {
    visited.add(implementation);
    if (isParenthesizedExpression(implementation) || isAsExpression(implementation) || isNonNullExpression(implementation)) {
      implementation = implementation.expression;
      continue;
    }
    if (!isIdentifier(implementation)) break;
    let symbol = isShorthandPropertyAssignment(implementation.parent)
      ? checker.getShorthandAssignmentValueSymbol(implementation.parent)
      : checker.getSymbolAtLocation(implementation);
    if (symbol?.flags && symbol.flags & SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
    if (!declaration) break;
    implementation = isVariableDeclaration(declaration) && declaration.initializer ? declaration.initializer : declaration;
  }
  return implementation;
}

test('one-implementer LevelView class slots are declared view seams', () => {
  const contractFile = 'src/render/levelView.ts';
  const contractSource = architectureSourceFile(contractFile);
  const contract = contractSource.statements.find(
    node => isInterfaceDeclaration(node) && node.name.text === 'LevelView',
  ) as ts.InterfaceDeclaration;
  const slotNames = new Set(
    contract.members.flatMap(member => (isMethodSignature(member) && member.name && isIdentifier(member.name) ? [member.name.text] : [])),
  );
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const resolvedContract = program
    .getSourceFile(resolve(contractFile))!
    .statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelView') as ts.InterfaceDeclaration;
  const contractSymbol = checker.getSymbolAtLocation(resolvedContract.name);
  const contractType = checker.getTypeAtLocation(resolvedContract);
  const owners = new Map<string, Set<string>>();
  const implementations = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const source = program.getSourceFile(resolve(file))!;
    function record(name: string, value: ts.Node): void {
      const users = owners.get(name) ?? new Set<string>();
      users.add(ownerLevel);
      owners.set(name, users);
      const implementation = viewImplementation(checker, value);
      const ids = implementations.get(name) ?? new Set<string>();
      ids.add(`${implementation.getSourceFile().fileName}:${implementation.pos}`);
      implementations.set(name, ids);
    }
    function walk(node: ts.Node): void {
      if (
        isMethodDeclaration(node) &&
        isObjectLiteralExpression(node.parent) &&
        node.name &&
        isIdentifier(node.name) &&
        slotNames.has(node.name.text)
      ) {
        record(node.name.text, node);
      }
      if (
        isPropertyAssignment(node) &&
        isIdentifier(node.name) &&
        slotNames.has(node.name.text) &&
        (isArrowFunction(node.initializer) ||
          isFunctionExpression(node.initializer) ||
          isIdentifier(node.initializer) ||
          isParenthesizedExpression(node.initializer) ||
          isAsExpression(node.initializer) ||
          isNonNullExpression(node.initializer))
      ) {
        record(node.name.text, node.initializer);
      }
      if (isShorthandPropertyAssignment(node) && slotNames.has(node.name.text)) record(node.name.text, node.name);
      if (
        isClassDeclaration(node) &&
        (checker.isTypeAssignableTo(checker.getTypeAtLocation(node), contractType) ||
          node.heritageClauses?.some(clause =>
            clause.types.some(type => {
              let symbol = checker.getSymbolAtLocation(type.expression);
              if (symbol?.flags && symbol.flags & SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
              return symbol === contractSymbol;
            }),
          ))
      ) {
        for (const member of node.members) {
          if (!member.name || !isIdentifier(member.name) || !slotNames.has(member.name.text)) continue;
          if (isMethodDeclaration(member)) record(member.name.text, member);
          else if (
            isPropertyDeclaration(member) &&
            member.initializer &&
            checker.getTypeAtLocation(member.initializer).getCallSignatures().length
          )
            record(member.name.text, member.initializer);
        }
      }
      forEachChild(node, walk);
    }
    walk(source);
  }
  const singleImplementers = [...owners]
    .filter(([name, levels]) => levels.size === 1 || implementations.get(name)?.size === 1)
    .map(([name]) => `LevelView.${name}`)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelView.'))
    .sort();
  expect(declared, 'view slot catalogue matches every one-implementer class slot').toEqual(singleImplementers);
  for (const name of declared) {
    const levels = [...owners.get(name.slice('LevelView.'.length))!].map(owner => Number(owner.slice(1))).sort((a, b) => a - b);
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(levels);
  }
});

test('one-implementer LevelViews registry slots are declared view seams', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const contractFile = architectureSourceFile('src/render/levelView.ts');
  const contract = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelViews')!;
  const contractSymbol = checker.getSymbolAtLocation((contract as ts.InterfaceDeclaration).name);
  const owners = new Map<string, Set<string>>();
  const implementations = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const source = program.getSourceFile(resolve(file))!;
    for (const statement of source.statements) {
      if (!isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        const type = declaration.type ?? (initializer && isSatisfiesExpression(initializer) ? initializer.type : undefined);
        if (!type || !isTypeReferenceNode(type) || !initializer) continue;
        let typeSymbol = checker.getSymbolAtLocation(type.typeName);
        if (typeSymbol?.flags && typeSymbol.flags & SymbolFlags.Alias) typeSymbol = checker.getAliasedSymbol(typeSymbol);
        if (typeSymbol !== contractSymbol) continue;
        for (const property of checker.getPropertiesOfType(checker.getTypeAtLocation(initializer))) {
          const users = owners.get(property.name) ?? new Set<string>();
          users.add(ownerLevel);
          owners.set(property.name, users);
          const declaration = property.valueDeclaration ?? property.declarations?.[0];
          if (!declaration) throw new Error(`Cannot resolve LevelViews.${property.name} in ${file}`);
          const value: ts.Node = isPropertyAssignment(declaration)
            ? declaration.initializer
            : isShorthandPropertyAssignment(declaration)
              ? declaration.name
              : declaration;
          const implementation = viewImplementation(checker, value);
          const ids = implementations.get(property.name) ?? new Set<string>();
          ids.add(`${implementation.getSourceFile().fileName}:${implementation.pos}`);
          implementations.set(property.name, ids);
        }
      }
    }
  }
  const singleImplementers = [...owners]
    .filter(([name, levels]) => levels.size === 1 || implementations.get(name)?.size === 1)
    .map(([name]) => `LevelViews.${name}`)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelViews.'))
    .sort();
  expect(declared, 'LevelViews catalogue matches every one-implementer registry slot').toEqual(singleImplementers);
  for (const name of declared) {
    const levels = [...owners.get(name.slice('LevelViews.'.length))!].map(owner => Number(owner.slice(1))).sort((a, b) => a - b);
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(levels);
  }
});
function assertLiteralRules(): void {
  expect(
    registeredRules.map(rule => rule.infected.focusRetention),
    'focus retention is one shared rule with only the declared per-level data variants',
  ).toEqual([
    'never',
    'never',
    'authored-or-same-target',
    'authored-or-same-target',
    'never',
    'complete-approach',
    'always',
    'authored-order-or-same-target',
    'never',
    'never',
  ]);
  const singletonValues = singleLevelLiterals(literalRulePaths(), registeredRules, singleLevelAllowlist);
  expect.soft(singletonValues, 'one-level enum values count as switches; defaults count for every level').toEqual([]);
}

function assertSentinelRules(): void {
  const found = ruleSentinels(
    files('src').filter(path => !path.includes('/levels/')),
    process.cwd(),
    singleLevelNullableObjectPaths(),
  );
  const expected = [
    'companion.contactYieldTicks',
    'perception.concealedSightM',
    'infected.sprinterEvery',
    'mega.profile.trail',
    'companion.brakeResponse',
    'damage.courierMelee',
  ];
  expect(
    expected.filter(path => !found.some(item => item.path === path)),
    'R7-2 scanner coverage proof',
  ).toEqual([]);
  const offenders = found.filter(item => {
    const seam = levelSeams.exceptions[`rules.${item.path}` as keyof typeof levelSeams.exceptions];
    const uses = seam && 'uses' in seam ? (seam.uses as readonly string[]) : undefined;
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
    .filter(isImportDeclaration)
    .find(
      statement =>
        statement.importClause?.namedBindings &&
        isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(item => item.name.text === name),
    );
  expect(binding, `explicit strategy import for ${name}`).toBeDefined();
  const module = (binding!.moduleSpecifier as ts.StringLiteral).text;
  const file = resolve(dirname(contractFile), module + '.ts');
  const source = architectureSourceFile(file);
  const strategy = source.statements.find(node => isInterfaceDeclaration(node) && node.name.text === name) as ts.InterfaceDeclaration;
  expect(strategy && ts.getJSDocTags(strategy).some(tag => tag.tagName.text === 'levelStrategy'), name).toBe(true);
  expect(strategy.members.length, `${name} declares behavior`).toBeGreaterThan(0);
  expect(strategy.members.every(isMethodSignature), `${name} supplies behavior rather than flags`).toBe(true);
  expect(strategy.heritageClauses ?? [], `${name} declares its methods explicitly`).toEqual([]);
  return strategy;
}

test('one-level LevelSimHooks and strategy methods are eliminated (short justified allowlist only)', () => {
  const contractFile = 'src/sim/level/level.ts';
  const contract = architectureSourceFile(contractFile);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  for (const statement of contract.statements) if (isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);

  const members = new Set<string>();
  const strategies = new Set<string>();
  function collect(type: ts.TypeNode | undefined, path: string, seen = new Set<string>()): void {
    if (!type) return;
    if (isTypeLiteralNode(type)) {
      for (const member of type.members) {
        if (!('name' in member) || !member.name || !isIdentifier(member.name)) continue;
        const memberPath = `${path}.${member.name.text}`;
        if (isPropertySignature(member)) collect(member.type, memberPath, seen);
        else {
          members.add(memberPath);
        }
      }
    } else if (isTypeReferenceNode(type) && isIdentifier(type.typeName)) {
      const name = type.typeName.text;
      if (seen.has(name)) return;
      const declaration = interfaces.get(name);
      if (declaration) {
        const next = new Set(seen).add(name);
        for (const member of declaration.members)
          if ('name' in member && member.name && isIdentifier(member.name)) {
            const memberPath = `${path}.${member.name.text}`;
            if (isPropertySignature(member)) collect(member.type, memberPath, next);
            else {
              members.add(memberPath);
            }
          }
      } else {
        const declaration = assertStrategyContract(name, contract, contractFile);
        strategies.add(path);
        for (const member of declaration.members) {
          if (!isMethodSignature(member) || !isIdentifier(member.name)) continue;
          const method = `${path}.${member.name.text}`;
          members.add(method);
        }
      }
    } else {
      expect(isFunctionTypeNode(type), `inspect every callable in ${path}; unsupported contract shapes cannot hide methods`).toBe(true);
      members.add(path);
    }
  }
  const root = interfaces.get('LevelSimHooks');
  expect(root, 'LevelSimHooks interface exists').toBeDefined();
  for (const member of root!.members)
    if (isPropertySignature(member) && member.name && isIdentifier(member.name))
      collect(member.type, member.name.text, new Set(['LevelSimHooks']));
    else if (isMethodSignature(member) && isIdentifier(member.name)) {
      members.add(member.name.text);
    }

  assertLiteralHooks();
  const identities = new Map<string, Set<string>>();
  const implementations = levelHookImplementations(process.cwd(), new Map(), identities);
  // Perception defaults every level to the shared senses functions; these are real implementations, not hook re-supplies.
  for (const [method, functionName] of [
    ['infected.senses.hears', 'hears'],
    ['infected.senses.tracks', 'tracks'],
  ] as const) {
    const owners = implementations.get(method) ?? new Set<string>();
    for (let i = 1; i <= 10; i++) if (i !== 5) owners.add(`L${i}`);
    implementations.set(method, owners);
    const functions = identities.get(method) ?? new Set<string>();
    functions.add(sharedSensesIdentity(functionName));
    identities.set(method, functions);
  }
  for (const [name, seam] of Object.entries(levelSeams.exceptions)) {
    if (!name.startsWith('hooks.')) continue;
    const method = name.slice('hooks.'.length).replace(/\(.*\)$/, '');
    expect([...(implementations.get(method) ?? [])].sort(), `${name} owners`).toEqual(seamLevelLabels(seam.levels));
  }
  const singleLevel = [...members].filter(member => implementations.get(member)?.size === 1);
  expect(
    files('src/levels').filter(
      file => /src\/levels\/L(?:[1-4]|[6-9]|10)\/hooks\.ts$/.test(file) && /standardSenses/.test(readFileSync(file, 'utf8')),
    ),
    'shared senses defaults must not be re-supplied as level implementations',
  ).toEqual([]);
  expect(
    [...members].filter(member => !implementations.has(member)),
    'every contract member must have a discovered implementation; aliases must not silently lower the count',
  ).toEqual([]);
  expect(members.size, 'the scanner must count callable contract members').toBeGreaterThan(0);
  assertPolicyAllowlist();
  expect(
    singleLevel.filter(path => !Object.keys(singleLevelAllowlist).some(key => key.replace(/\(.*\)$/, '') === `hooks.${path}`)),
    `single-level hook methods: ${singleLevel.sort().join(', ')}`,
  ).toEqual([]);
  for (const strategy of strategies) {
    const methods = [...implementations].filter(([method]) => method.startsWith(`${strategy}.`));
    const levels = new Set(methods.flatMap(([, owners]) => [...owners]));
    expect(levels.size, `${strategy} needs at least two implementing levels`).toBeGreaterThanOrEqual(2);
    for (const [method] of methods)
      expect(identities.get(method)?.size ?? 0, `${method} needs distinct implementations`).toBeGreaterThanOrEqual(2);
    for (const [method, owners] of methods)
      expect([...owners].sort(), `${method} must be supplied by every implementer of its strategy`).toEqual([...levels].sort());
  }
});
