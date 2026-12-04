import {
  sharedRuntimeOwners,
  sharedRecordFields,
  stateRecordDeclarations,
  undeclaredSharedRuntimeFields,
} from '../helpers/sharedRuntimeOwners';
import { controllerSurfaces } from '../helpers/controllerSurfaces';
import { sharedLevelCapabilities, hudCapabilities, sharedLevelData, sharedRuntimeData } from '../helpers/levelCapabilities';
// Architecture contract: the deterministic sim (src/sim) is shared by the browser, bots, replays and every test.
// It must stay free of renderer/DOM code and unseeded randomness. The packages of src (src/<pkg>, and src/sim/<pkg>
// inside the sim) form a layered graph without value-import cycles (tests/helpers/packageGraph.ts).
import { expect, test } from 'vitest';
import ts from 'typescript';

import { ESLint } from 'eslint';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import {
  booleanRulePaths,
  levelHookImplementations,
  literalRulePaths,
  singleLevelBooleans,
  singleLevelLiterals,
} from '../helpers/levelPolicyImplementations';
import {
  handRolledClaimSlots,
  typedPreparationEventClaims,
  typedPreparationEvents,
  typedHostServiceCommands,
  typedLevelMethodCalls,
  typedLevelFieldWriters,
  typedServiceFieldSymbols,
  typedLevelPackageMemberOwners,
  typedLevelCampaignMemberOwners,
  typedInterfaceMemberOwners,
  typedNestedPolicyMemberOwners,
  typedWorldFlagOwners,
  typedLevelEvents,
  typedHostMembers,
  registrySearchViolations,
} from '../helpers/levelSeamScanner';
import { ruleSentinels } from '../helpers/ruleSentinels';
import { entityFieldSymbols, entityFieldWriters, undeclaredEntityFields } from '../helpers/entityFieldWriters';
import { architectureProgram, architectureSourceFile, architectureRootSymbol } from '../helpers/architectureProgram';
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
  forEachChild,
  isArrowFunction,
  isAsExpression,
  isCallExpression,
  isClassDeclaration,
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
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignature,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isStringLiteral,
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
  expect(registrySearchViolations(), 'shared registry consumers fold every package').toEqual([]);
});

/** Exceptions cover rule leaves, individual enum values and methods together. */
const singleLevelAllowlist = Object.fromEntries(Object.entries(levelSeams.hooks).map(([key, seam]) => [key, seam.reason]));

/** Rule-data sentinel shapes the scanner cannot distinguish from a level switch; kept local to the scanner assertion. */
const scannerExemptions = new Map<string, number>([
  ['src/sim/ai/MegaPursuit.ts:mega.profile.entryBehindM:this.world.rules.mega.profile.entryBehindM > 0', 1],
  ['src/sim/ai/MegaPursuit.ts:mega.arena:this.world.rules.mega.arena ?? undefined', 1],
  ['src/sim/ai/MegaPursuit.ts:mega.arena:rule', 13],
  ['src/sim/ai/MegaPursuit.ts:mega.arena.radiusM:leash !== null', 2],
  ['src/sim/combat/Damage.ts:mega.profile.armour:armour', 6],
  ['src/sim/outbreak/AllyTactics.ts:allies.restingDeck:!deck', 1],
  ['src/sim/ai/SpawnDirector.ts:director.frameRadiusM:dilation > 0', 4],
  ['src/sim/ai/SpawnDirector.ts:director.fallbackFrameScale:dilation > 0', 4],
  ['src/sim/ai/SpawnDirector.ts:director.frameRadiusM:w > 0', 1],
  ['src/sim/ai/SpawnDirector.ts:director.fallbackFrameScale:w > 0', 1],
  ['src/sim/followers/goal.ts:followers.briskSwayM:offset === 0', 1],
  ['src/sim/followers/goal.ts:followers.swayM:offset === 0', 1],
  ['src/sim/population/spawnQuotas.ts:director.spawnQuotas:!quotas', 1],
]);

function unexemptSentinels<T extends { file: string; path: string; code: string }>(items: T[]): T[] {
  const remaining = new Map(scannerExemptions);
  return items.filter(item => {
    const key = `${item.file}:${item.path}:${item.code}`;
    const count = remaining.get(key) ?? 0;
    if (!count) return true;
    remaining.set(key, count - 1);
    return false;
  });
}

/** Remaining view exceptions share one ratchet across flags and methods. */
const singleViewAllowlist: Record<string, string> = Object.fromEntries(
  Object.entries(levelViewSeams)
    .filter(([name]) => name.startsWith('presentation.'))
    .map(([name, seam]) => [name, seam.reason]),
);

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

function assertOwnerSet(actual: readonly string[], declared: readonly number[], label: string): void {
  expect([...actual].sort(), label).toEqual(seamLevelLabels(declared));
}

function assertCarCollectionWriterFixture(): void {
  const root = mkdtempSync(resolve(tmpdir(), 'r10-car-writer-'));
  try {
    mkdirSync(resolve(root, 'src/sim/vehicles'), { recursive: true });
    mkdirSync(resolve(root, 'src/sim/root'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L9'), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/vehicles/types.ts'), 'export interface Car { staged: boolean }');
    writeFileSync(
      resolve(root, 'src/sim/root/SimWorld.ts'),
      `import type { Car } from '../vehicles/types';
export class SimWorld { systems = { vehicles: { cars: new Map<string, Car>() } }; solids = {}; read(car: Car) { return car.staged; } }
`,
    );
    writeFileSync(
      resolve(root, 'src/levels/L9/write.ts'),
      `import type { SimWorld } from '../../sim/root/SimWorld';
export function write(world: SimWorld): void { world.systems.vehicles.cars.get('apc')!.staged = true; }
`,
    );
    const program = architectureProgram(root, ['src/sim/vehicles/types.ts', 'src/sim/root/SimWorld.ts', 'src/levels/L9/write.ts']);
    const writers = sharedRuntimeOwners(program);
    expect(
      [...(writers.get('src/sim/vehicles/types.ts:Car.staged') ?? [])],
      'Map.get() writes to shared Car fields are discovered',
    ).toEqual(['L9']);
    const car = 'src/sim/vehicles/types.ts:Car.staged';
    expect(undeclaredSharedRuntimeFields(writers, {}), 'accessor writes require a seam').toEqual([car]);
    expect(undeclaredSharedRuntimeFields(writers, { [car]: { levels: [8, 9] } }), 'accessor owners cannot be padded').toEqual([car]);
    expect(undeclaredSharedRuntimeFields(writers, { [car]: { levels: [9] } })).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function assertRuntimeValueAndWriteShapeFixture(): void {
  const root = mkdtempSync(resolve(tmpdir(), 'r11-runtime-values-'));
  try {
    mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L1'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L2'), { recursive: true });
    writeFileSync(resolve(root, 'src/shared/types.ts'), `
export interface Item { paddedNull: string | null | undefined; multiplier: 0 | 1 | 2; mode: 'plain' | 'gate' }
export const baselineTraits: Item = { paddedNull: null, multiplier: 0, mode: 'plain' };
export class Registry { item: Item = baselineTraits; items: Item[] = []; read() { return [this.item.paddedNull, this.item.multiplier, this.item.mode]; } }
export const knobs: Item[] = [];
export function register(_value: Partial<Item>): void {}
export function makeItem(multiplier: number, mode: 'plain' | 'gate'): Item { return { ...baselineTraits, multiplier, mode }; }
`);
    writeFileSync(resolve(root, 'src/levels/L1/write.ts'), `
import { register, type Item } from '../../shared/types';
const padded: Partial<Item> = { paddedNull: undefined, multiplier: 0, mode: 'plain' };
register(padded);
`);
    writeFileSync(resolve(root, 'src/levels/L2/write.ts'), `
import { Registry, knobs, makeItem, register, type Item } from '../../shared/types';
const registry = new Registry();
const suppliedName = (): string => 'gate';
register({ paddedNull: suppliedName(), multiplier: 1, mode: 'gate' });
const alias = { paddedNull: null, multiplier: 2, mode: 'plain' };
registry.items.push(alias);
knobs.push(alias);
registry.items.push(makeItem(1, 'gate'));
Reflect.set(registry.item, 'mode', 'gate');
Reflect.deleteProperty(registry.item, 'mode');
`);
    const program = architectureProgram(root, [
      'src/shared/types.ts', 'src/levels/L1/write.ts', 'src/levels/L2/write.ts',
    ]);
    const owners = sharedRuntimeOwners(program);
    for (const field of ['paddedNull', 'multiplier', 'mode']) {
      const path = `src/shared/types.ts:Item.${field}`;
      expect([... (owners.get(path) ?? [])], `${field} excludes the shared default supplier`).toEqual(['L2']);
      expect(owners.singleValueFields.has(path), `${field} detects a one-level non-default value`).toBe(true);
      expect(undeclaredSharedRuntimeFields(new Map([[path, owners.get(path)!]]), {}, owners.singleValueFields),
        `${field} requires an owner declaration`).toEqual([path]);
      expect(undeclaredSharedRuntimeFields(new Map([[path, owners.get(path)!]]), { [path]: { levels: [2] } }, owners.singleValueFields)).toEqual([]);
    }
    expect([...owners.unattributableWrites].some(write => write.includes('positional arguments to shared factory'))).toBe(true);
    expect([...owners.unattributableWrites].some(write => write.includes('untyped alias pushed into shared array'))).toBe(true);
    expect([...owners.unattributableWrites].filter(write => write.includes('untyped alias pushed into shared array')).length).toBe(2);
    expect([...owners.unattributableWrites].some(write => write.includes('Reflect.set on shared'))).toBe(true);
    expect([...owners.unattributableWrites].some(write => write.includes('Reflect.deleteProperty on shared'))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('runtime owner value defaults and unattributable write shapes have negative fixtures', () => {
  assertRuntimeValueAndWriteShapeFixture();
});

function levelSeamOwners(): { events: Map<string, Set<string>>; commands: Map<string, Set<string>>; preparationClaims: Set<string> } {
  const subscriptions = typedLevelEvents();
  expect(subscriptions.unresolved, 'event subscription names must resolve to literal values').toEqual([]);
  return {
    events: subscriptions.events,
    commands: typedLevelMethodCalls(process.cwd(), architectureProgram(), false),
    preparationClaims: typedPreparationEventClaims(),
  };
}

test('declared level seams are discovered on their real events and public commands', () => {
  const discovered = levelSeamOwners();
  for (const [kind, entries] of Object.entries(levelSeams))
    for (const [name, seam] of Object.entries(entries)) {
      if (!('reason' in seam)) continue;
      expect(seam.reason.trim().length, `${kind}.${name} reason`).toBeGreaterThan(20);
      expect(seam.reason, `${kind}.${name} reason is one line`).not.toMatch(/[\r\n]/);
      expect(
        seam.levels.every((level: number) => Number.isInteger(level) && level >= 1 && level <= 10),
        `${kind}.${name} owners are level ids`,
      ).toBe(true);
    }
  for (const [event, seam] of Object.entries(levelSeams.events))
    expect([...(discovered.events.get(event) ?? [])].sort(), `${event} subscribers`).toEqual(seamLevelLabels(seam.levels));
  for (const [method, events] of typedPreparationEvents()) {
    expect(events.size, `${method} emits a named seam event`).toBeGreaterThan(0);
    expect(
      [...events].filter(event => !Object.hasOwn(levelSeams.events, event)),
      `${method} event is catalogued`,
    ).toEqual([]);
  }
  expect(
    [...discovered.preparationClaims].filter(event => !Object.hasOwn(levelSeams.events, event)).sort(),
    'undeclared preparation events',
  ).toEqual([]);
  for (const [command, seam] of Object.entries(levelSeams.commands))
    expect([...(discovered.commands.get(command) ?? [])].sort(), `${command} callers`).toEqual(seamLevelLabels(seam.levels));
  const commandSeams = [...typedLevelMethodCalls()]
    .filter(([name, owners]) => owners.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  expect(commandSeams, 'every one-caller setter and command is declared').toEqual(Object.keys(levelSeams.commands).sort());
});

test('shared preparation events and claims go through ClaimPoint', () => {
  expect(handRolledClaimSlots(process.cwd(), architectureProgram()), 'hand-rolled claim slots').toEqual([]);
});

function assertPolicyAllowlist(): void {
  expect(
    Object.values(singleLevelAllowlist).every(reason => reason.length > 20 && !reason.includes('\n')),
    'each exception needs a one-line justification',
  ).toBe(true);
}

function assertPolicyFactoriesFixture(): void {
  const fixtureRoot = mkdtempSync(resolve(tmpdir(), 'r10-policy-'));
  try {
    mkdirSync(resolve(fixtureRoot, 'src/levels/L9'), { recursive: true });
    mkdirSync(resolve(fixtureRoot, 'src/levels/L8'), { recursive: true });
    writeFileSync(
      resolve(fixtureRoot, 'src/types.ts'),
      `export interface LevelVehiclePolicy { install?: () => void; speedScale?: (id: string) => number; rogue?: () => void }
export interface LevelController { vehicles: LevelVehiclePolicy }
export interface LevelPackage { feature?: boolean; stable?: number; }
export interface LevelCampaign { liveSave?(): void; resume?: { migrate(): number; valid(): boolean } }
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/factory.ts'),
      `import type { LevelVehiclePolicy } from './types';
export function crossingVehiclePolicy(): LevelVehiclePolicy { return { install() {}, speedScale: () => 1 }; }
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/levels/L9/controller.ts'),
      `import type { LevelController } from '../../types';
import { crossingVehiclePolicy } from '../../factory';
export class L9Controller implements LevelController { vehicles = crossingVehiclePolicy(); }
export const packageNine = { feature: true } satisfies import('../../types').LevelPackage;
function makeCampaign() { return { liveSave() {} }; }
export const campaignNine: import('../../types').LevelCampaign = { ...makeCampaign() };
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/levels/L8/controller.ts'),
      `import type { LevelController } from '../../types';
export class L8Controller implements LevelController { vehicles = { install() {} }; }
type PackageAlias = import('../../types').LevelPackage;
export function packageEight(): PackageAlias { return { stable: 3 }; }
const codec = { migrate: () => 1, valid() { return true; } };
function resumeCodec() { return codec; }
export const campaignEight: import('../../types').LevelCampaign = { resume: resumeCodec() };
`,
    );
    const fixtureProgram = architectureProgram(fixtureRoot, [
      'src/types.ts',
      'src/factory.ts',
      'src/levels/L9/controller.ts',
      'src/levels/L8/controller.ts',
    ]);
    const factoryOwners = typedNestedPolicyMemberOwners('LevelController', 'vehicles', fixtureRoot, fixtureProgram);
    const packageOwners = typedLevelPackageMemberOwners(fixtureRoot, fixtureProgram);
    expect([...(packageOwners.get('feature') ?? [])]).toEqual(['L9']);
    expect([...(packageOwners.get('stable') ?? [])]).toEqual(['L8']);
    const campaignOwners = typedLevelCampaignMemberOwners(fixtureRoot, fixtureProgram);
    expect([...(campaignOwners.get('liveSave') ?? [])]).toEqual(['L9']);
    expect([...(campaignOwners.get('resume.migrate') ?? [])]).toEqual(['L8']);
    expect([...(campaignOwners.get('resume.valid') ?? [])]).toEqual(['L8']);
    expect(undeclaredSharedRuntimeFields(new Map([['liveSave', campaignOwners.get('liveSave')!]]), {})).toEqual(['liveSave']);

    expect(undeclaredSharedRuntimeFields(new Map([['feature', packageOwners.get('feature')!]]), {})).toEqual(['feature']);

    expect([...(factoryOwners.get('install') ?? [])].sort(), 'concrete and factory members share type-based discovery').toEqual([
      'L8',
      'L9',
    ]);
    expect([...(factoryOwners.get('speedScale') ?? [])].sort(), 'factory return members belong to the calling level').toEqual(['L9']);
    expect(factoryOwners.has('rogue'), 'members absent from factory output stay undiscovered').toBe(false);
    expect(() =>
      assertOwnerSet([...(factoryOwners.get('speedScale') ?? [])], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'blanket factory owner fixture'),
    ).toThrow();
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
}

/** Generated catalogue prose is not a reason: each entry says why this owner or value, not which template it filled. */
const templateReasons = [
  /supplies its authored .+ campaign data or decision\./,
  /implement .+ as the level-owned mission lifecycle behavior\./,
  /value used for common timing, geometry or measurement arithmetic\./,
];

test('LevelController vehicle surfaces are discovered by type and completely declared', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const contractFile = program.getSourceFile(resolve(process.cwd(), 'src/sim/level/level.ts'))!;
  for (const [name, contract] of Object.entries(levelSeams.controllerContracts)) {
    const declaration = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === name);
    expect(declaration, `${name} contract exists`).toBeDefined();
    const type = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation((declaration as ts.InterfaceDeclaration).name)!);
    const callables = controllerSurfaces(checker, type).filter(path => name !== 'LevelController' || !path.startsWith('vehicles.'));
    const expectedMembers = new Set([...checker.getPropertiesOfType(type).map(property => property.name), ...callables]);
    // A nested record exposes data beside its callable members (autosave.checkpointSet); include those siblings so the
    // catalogue never needs a second hand-written member list.
    for (const path of callables) {
      const parts = path.split('.');
      if (parts.length < 2) continue;
      let parent = type;
      for (const part of parts.slice(0, -1)) {
        const property = checker.getNonNullableType(parent).getProperty(part);
        if (!property) break;
        parent = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? declaration!);
      }
      for (const property of checker.getPropertiesOfType(checker.getNonNullableType(parent))) {
        const child = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(property, declaration!));
        if (child.flags & ts.TypeFlags.BooleanLike)
          expectedMembers.add(`${parts.slice(0, -1).join('.')}.${property.name}`);
      }
    }
    expect([...expectedMembers].sort(), `${name} members are completely inventoried`).toEqual(Object.keys(contract.memberOwners).sort());
    const owners =
      name === 'LevelController'
        ? typedInterfaceMemberOwners(name, process.cwd(), program)
        : typedLevelCampaignMemberOwners(process.cwd(), program);
    if (name !== 'LevelController')
      expect([...owners.keys()].sort(), 'all supplied campaign members are declared').toEqual(Object.keys(contract.memberOwners).sort());
    for (const [member, seam] of Object.entries(contract.memberOwners)) {
      expect(seam.levels.length, `${name}.${member} has a real owner`).toBeGreaterThan(0);
      expect(seam.reason.trim().length, `${name}.${member} reason`).toBeGreaterThan(20);
      expect(templateReasons.some(pattern => pattern.test(seam.reason)), `${name}.${member} reason is specific`).toBe(false);
      assertOwnerSet([...(owners.get(member) ?? [])], seam.levels, `${name}.${member} owners`);
    }
    if (name === 'LevelController') {
      const nested = controllerSurfaces(checker, type).filter(path => path.includes('.'));
      const expectedNested = Object.keys(levelSeams.vehiclePort).map(member => `vehicles.${member}`);
      expect(nested, `${name} nested callable surfaces are completely declared`).toEqual(expectedNested.sort());
    }
  }
  const controller = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelController');
  if (!controller || !isInterfaceDeclaration(controller)) throw new Error('LevelController contract missing');
  const vehicles =
    controller && isInterfaceDeclaration(controller)
      ? controller.members.find(member => isPropertySignature(member) && isIdentifier(member.name) && member.name.text === 'vehicles')
      : undefined;
  expect(vehicles, 'LevelController.vehicles type exists').toBeDefined();
  const controllerType = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(controller.name)!);
  const vehiclesSymbol = checker.getPropertiesOfType(controllerType).find(property => property.name === 'vehicles')!;
  const vehicleType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(vehiclesSymbol, controller));
  const discovered = checker
    .getPropertiesOfType(vehicleType)
    .filter(
      property =>
        checker
          .getNonNullableType(checker.getTypeOfSymbolAtLocation(property, vehiclesSymbol.valueDeclaration ?? controller!))
          .getCallSignatures().length > 0,
    )
    .map(property => property.name)
    .sort();
  const declared = Object.keys(levelSeams.vehiclePort).sort();
  expect(discovered, `every callable on the vehicle port has an explicit seam entry (${checker.typeToString(vehicleType)})`).toEqual(
    declared,
  );

  const owners = typedNestedPolicyMemberOwners('LevelController', 'vehicles', process.cwd(), program);
  for (const [member, seam] of Object.entries(levelSeams.vehiclePort))
    assertOwnerSet([...(owners.get(member) ?? [])], seam.levels, `LevelController.vehicles.${member} owners`);
  assertCarCollectionWriterFixture();
  expect(() => assertOwnerSet(['L10'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'false owner fixture')).toThrow();
  assertPolicyFactoriesFixture();
  const flagOwners = levelSeams.controllerContracts.LevelController.flagOwners;
  expect(Object.keys(flagOwners).sort(), 'every LevelFlag has an explicit owner').toEqual([
    'bossReveal',
    'bossVulnerable',
    'finaleActive',
    'holdingPosition',
    'hostilesCalmed',
    'objectiveCarried',
    'trapArmed',
    'trapSpent',
  ]);
  const computedFlagOwners = typedWorldFlagOwners(program);
  assertOwnerSet(
    [...new Set([...computedFlagOwners.values()].flatMap(owners => [...owners]))],
    [...(typedInterfaceMemberOwners('LevelController').get('worldFlag') ?? [])].map(owner => Number(owner.slice(1))),
    'every worldFlag implementation supplies discoverable flag answers',
  );
  expect([...computedFlagOwners.keys()].sort()).toEqual(Object.keys(flagOwners).sort());
  for (const [flag, seam] of Object.entries(flagOwners))
    assertOwnerSet([...(computedFlagOwners.get(flag) ?? [])], seam.levels, `LevelController.worldFlag(${flag}) owner`);
});

test('LevelPackage singleton members are inventoried with exact type-discovered owners', () => {
  const owners = typedLevelPackageMemberOwners();
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const declaration = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelPackage')!;
  expect([...owners.keys()].sort(), 'every LevelPackage member is discovered').toEqual(
    checker
      .getPropertiesOfType(checker.getTypeAtLocation(declaration))
      .map(property => property.name)
      .sort(),
  );
  const singleton = [...owners]
    .filter(([, levels]) => levels.size === 1)
    .map(([name]) => name)
    .sort();
  expect(singleton, 'every single-owner LevelPackage member is declared').toEqual(Object.keys(levelSeams.packageMembers).sort());
  for (const [member, seam] of Object.entries(levelSeams.packageMembers))
    expect([...(owners.get(member) ?? [])].sort(), `LevelPackage.${member} owners`).toEqual(seamLevelLabels(seam.levels));
});

function bindContractSeams(
  program: ts.Program,
  fields: ReadonlyMap<ts.Symbol, string>,
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  declarations: Record<string, { readonly levels: readonly number[] }>,
): void {
  const checker = program.getTypeChecker();
  const roots = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .filter(isInterfaceDeclaration);
  const contracts: [string, [string, { readonly levels: readonly number[] }][]][] = [
    [
      'LevelSimHooks',
      Object.entries(levelSeams.hooks)
        .filter(([name]) => name.startsWith('hooks.'))
        .map(([name, seam]) => [name.slice(6).replace(/\(.*\)$/, ''), seam]),
    ],
    ['LevelVehiclePolicy', Object.entries(levelSeams.vehiclePort)],
    ['LevelController', Object.entries(levelSeams.controllerContracts.LevelController.memberOwners)],
    [
      'LevelPresentation',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('presentation.'))
        .map(([name, seam]) => [name.slice('presentation.'.length), seam]),
    ],
    [
      'LevelView',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('LevelView.'))
        .map(([name, seam]) => [name.slice('LevelView.'.length), seam]),
    ],
    [
      'LevelViews',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('LevelViews.'))
        .map(([name, seam]) => [name.slice('LevelViews.'.length), seam]),
    ],
  ];
  for (const [name, seams] of contracts) {
    const root = roots.find(node => node.name.text === name)!;
    for (const [path, seam] of seams) {
      let type = checker.getTypeAtLocation(root),
        symbol: ts.Symbol | undefined;
      for (const part of path.split('.')) {
        symbol = checker.getNonNullableType(type).getProperty(part);
        const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
        if (!symbol || !declaration) throw new Error(`Missing ${name}.${path}`);
        type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
      }
      const field = symbol && fields.get(architectureRootSymbol(checker, symbol));
      if (field && owners.has(field)) declarations[field] = seam;
    }
  }
}

test('single-level writers of public world systems fields stay on the shared allowlist', () => {
  const runtimeOwners = sharedRuntimeOwners();
  expect([...runtimeOwners.unattributableWrites], 'level code must not write shared records through unattributable shapes').toEqual([]);
  const attackCooldown = 'src/data/barricades.ts:BarricadeTraits.attackCooldownTicks';
  expect([... (runtimeOwners.get(attackCooldown) ?? [])], 'attackCooldownTicks has one non-default supplier').toEqual(['L6']);
  expect(runtimeOwners.singleValueFields.has(attackCooldown)).toBe(true);
  const program = architectureProgram();
  const recordFields = sharedRecordFields(program, program.getTypeChecker());
  const knownFields = new Set(recordFields.values());
  for (const [field, reason] of Object.entries(sharedRuntimeData)) {
    expect(knownFields.has(field), `${field} neutral-data declaration still exists`).toBe(true);
    expect(reason.length, `${field} neutral-data justification`).toBeGreaterThan(20);
    expect(templateReasons.some(pattern => pattern.test(reason)), `${field} neutral-data justification is specific`).toBe(false);
  }

  const neutralFields = new Set(Object.keys(sharedRuntimeData));
  for (const [symbol, path] of typedServiceFieldSymbols(program)) {
    const field = recordFields.get(symbol);
    if (field && sharedLevelData[path]) neutralFields.add(field);
  }
  const declarations: Record<string, { readonly levels: readonly number[] }> = { ...levelSeams.runtimeFields };
  for (const [symbol, name] of entityFieldSymbols(program)) {
    const seam = (levelSeams.entityFields as Readonly<Record<string, { readonly levels: readonly number[] }>>)[name];
    const field = recordFields.get(symbol);
    if (seam && field && runtimeOwners.has(field)) declarations[field] = seam;
  }
  for (const [field] of runtimeOwners) {
    const member = field.split(':')[1];
    const packageMember = member?.startsWith('LevelPackage.') ? member.slice('LevelPackage.'.length) : undefined;
    if (packageMember) {
      const seam = (levelSeams.packageMembers as Readonly<Record<string, { readonly levels: readonly number[] }>>)[packageMember];
      if (seam) declarations[field] = seam;
    }
    if (member?.startsWith('LevelCampaign.')) {
      const seam = (
        levelSeams.controllerContracts.LevelCampaign.memberOwners as Readonly<Record<string, { readonly levels: readonly number[] }>>
      )[member.slice('LevelCampaign.'.length)];
      if (seam) declarations[field] = seam;
    }
  }
  bindContractSeams(program, recordFields, runtimeOwners, declarations);
  for (const [field, seam] of Object.entries(levelViewSeams)) if (field.startsWith('src/')) declarations[field] = seam;
  // r11-gate-view removes these render fields in parallel; the orchestrator deletes this temporary test-local list at merge.
  const PENDING_R11_GATE_VIEW = [
    'src/data/barricades.ts:BarricadeTraits.render.hinge',
    'src/data/barricades.ts:BarricadeTraits.render.yScale',
    'src/data/barricades.ts:BarricadeTraits.render.asset',
  ];
  expect(PENDING_R11_GATE_VIEW.filter(field => !runtimeOwners.has(field)), 'pending gate-view fields remain live until lane merge').toEqual([]);
  for (const field of PENDING_R11_GATE_VIEW) {
    expect([...(runtimeOwners.get(field) ?? [])], `${field} non-default supplier`).toEqual(['L6']);
    expect(runtimeOwners.singleValueFields.has(field), `${field} is one-level non-default data`).toBe(true);
  }
  const auditedOwners = new Map([...runtimeOwners].filter(([field]) => !neutralFields.has(field) && !PENDING_R11_GATE_VIEW.includes(field)));
  expect(
    undeclaredSharedRuntimeFields(auditedOwners, stateRecordDeclarations(auditedOwners, declarations), runtimeOwners.singleValueFields),
    'shared typed field owners require explicit declarations',
  ).toEqual([]);
  const writers = typedLevelFieldWriters();
  const singleWriter = [...writers]
    .filter(([, owners]) => owners.size === 1)
    .map(([field]) => field)
    .sort();
  expect(
    singleWriter.filter(field => !sharedLevelData[field]),
    `single-level world system writers: ${singleWriter.map(field => `${field} (${[...(writers.get(field) ?? [])].join()})`).join(', ')}`,
  ).toEqual([]);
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
  const owners = typedHostMembers('LevelViewHost', process.cwd(), architectureProgram(), true);
  const singleCallers = [...owners]
    .filter(([name, levels]) => levels.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelViewHost.'))
    .sort();
  expect(declared, 'view command catalogue matches every one-caller command').toEqual(singleCallers);
  const hud = typedHostMembers('LevelHudHost');
  const singleHud = [...hud]
    .filter(([name, owners]) => owners.size === 1 && !hudCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declaredHud = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelHudHost.'))
    .sort();
  expect(declaredHud, 'HUD catalogue matches every one-level host member').toEqual(singleHud);
  for (const name of declaredHud)
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(
      [...hud.get(name)!].map(owner => Number(owner.slice(1))),
    );

  for (const name of declared) {
    const owner = [...owners.get(name)!][0];
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual([Number(owner.slice(1))]);
  }
});

test('one-caller commands exposed by LevelViewHost services are declared view seams', () => {
  const discovered = typedHostServiceCommands('LevelViewHost', process.cwd(), architectureProgram(), new Set(Object.keys(levelViewSeams)));
  const actual = [...discovered.commands]
    .filter(([name, owners]) => owners.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => [...discovered.services].some(service => name.startsWith(`${service}.`)))
    .sort();
  expect(declared, 'one-caller view service commands match the catalogue').toEqual(actual);
  for (const name of declared)
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(
      [...discovered.commands.get(name)!].map(owner => Number(owner.slice(1))),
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
  ).toEqual(['never', 'never', 'authored-or-same-target', 'authored-or-same-target', 'never', 'never', 'never', 'never', 'never', 'never']);
  const singletonValues = singleLevelLiterals(literalRulePaths(), registeredRules, singleLevelAllowlist);
  expect.soft(singletonValues, 'one-level enum values count as switches; defaults count for every level').toEqual([]);
}

function assertSentinelRules(): void {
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
    .filter(
      ([key, owners]) =>
        owners.size === 1 && !singleLevelAllowlist[`hooks.${key.split('=')[0]}`] && !singleLevelAllowlist[`hooks.${key.split('(')[0]}`],
    )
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
  for (const [name, seam] of Object.entries(levelSeams.hooks)) {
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
    const levels = new Set(methods.filter(([method]) => !singleLevelAllowlist[`hooks.${method}`]).flatMap(([, owners]) => [...owners]));
    const declared = methods.every(([method]) => Boolean(singleLevelAllowlist[`hooks.${method}`]));
    if (!declared) expect(levels.size, `${strategy} needs at least two implementing levels`).toBeGreaterThanOrEqual(2);
    for (const [method] of methods)
      if (!singleLevelAllowlist[`hooks.${method}`])
        expect(identities.get(method)?.size ?? 0, `${method} needs distinct implementations`).toBeGreaterThanOrEqual(2);
    for (const [method, owners] of methods)
      if (!singleLevelAllowlist[`hooks.${method}`])
        expect([...owners].sort(), `${method} must be supplied by every implementer of its strategy`).toEqual([...levels].sort());
  }
});
