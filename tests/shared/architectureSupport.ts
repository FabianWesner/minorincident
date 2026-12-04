import {
  sharedRuntimeOwners,
  sharedRecordFields,
  stateRecordDeclarations,
  undeclaredSharedRuntimeFields,
} from '../helpers/sharedRuntimeOwners';
export { sharedRuntimeOwners, sharedRecordFields, stateRecordDeclarations, undeclaredSharedRuntimeFields };

import { controllerSurfaces } from '../helpers/controllerSurfaces';
export { controllerSurfaces };

import { sharedLevelCapabilities, hudCapabilities, sharedLevelData, sharedRuntimeData } from '../helpers/levelCapabilities';
export { sharedLevelCapabilities, hudCapabilities, sharedLevelData, sharedRuntimeData };

// Architecture contract: the deterministic sim (src/sim) is shared by the browser, bots, replays and every test.
// It must stay free of renderer/DOM code and unseeded randomness. The packages of src (src/<pkg>, and src/sim/<pkg>
// inside the sim) form a layered graph without value-import cycles (tests/helpers/packageGraph.ts).
import { expect, test } from 'vitest';
export { expect, test };

import ts from 'typescript';
export { ts };



import { ESLint } from 'eslint';
export { ESLint };

import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
export { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync };

import { dirname, resolve } from 'node:path';
export { dirname, resolve };

import { tmpdir } from 'node:os';
export { tmpdir };

import {
  booleanRulePaths,
  levelHookImplementations,
  literalRulePaths,
  singleLevelBooleans,
  singleLevelLiterals,
} from '../helpers/levelPolicyImplementations';
export { booleanRulePaths, levelHookImplementations, literalRulePaths, singleLevelBooleans, singleLevelLiterals };

import {
  handRolledClaimSlots,
  typedPreparationEventClaims,
  typedPreparationEvents,
  typedPreparationHooks,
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
export { handRolledClaimSlots, typedPreparationEventClaims, typedPreparationEvents, typedPreparationHooks, typedHostServiceCommands, typedLevelMethodCalls, typedLevelFieldWriters, typedServiceFieldSymbols, typedLevelPackageMemberOwners, typedLevelCampaignMemberOwners, typedInterfaceMemberOwners, typedNestedPolicyMemberOwners, typedWorldFlagOwners, typedLevelEvents, typedHostMembers, registrySearchViolations };

import { ruleSentinels } from '../helpers/ruleSentinels';
export { ruleSentinels };

import { entityFieldSymbols, entityFieldWriters, undeclaredEntityFields } from '../helpers/entityFieldWriters';
export { entityFieldSymbols, entityFieldWriters, undeclaredEntityFields };

import { architectureProgram, architectureSourceFile, architectureRootSymbol } from '../helpers/architectureProgram';
export { architectureProgram, architectureSourceFile, architectureRootSymbol };

import { levelSeams } from '../../src/sim/level/seams';
export { levelSeams };

import { describeCycle, forbiddenImportEdges, packageCycles, packageGraph, srcImportEdges, type ImportEdge } from '../helpers/packageGraph';
export { describeCycle, forbiddenImportEdges, packageCycles, packageGraph, srcImportEdges, ImportEdge };


import { level1Rules } from '../../src/levels/L1/rules';
export { level1Rules };

import { level2Rules } from '../../src/levels/L2/rules';
export { level2Rules };

import { level3Rules } from '../../src/levels/L3/rules';
export { level3Rules };

import { level4Rules } from '../../src/levels/L4/rules';
export { level4Rules };

import { level5Rules } from '../../src/levels/L5/rules';
export { level5Rules };

import { level6Rules } from '../../src/levels/L6/rules';
export { level6Rules };

import { level7Rules } from '../../src/levels/L7/rules';
export { level7Rules };

import { level8Rules } from '../../src/levels/L8/rules';
export { level8Rules };

import { level9Rules } from '../../src/levels/L9/rules';
export { level9Rules };

import { level10Rules } from '../../src/levels/L10/rules';
export { level10Rules };

import { levelOnePresentation } from '../../src/levels/L1/presentation';
export { levelOnePresentation };

import { levelTwoPresentation } from '../../src/levels/L2/presentation';
export { levelTwoPresentation };

import { levelThreePresentation } from '../../src/levels/L3/presentation';
export { levelThreePresentation };

import { levelFourPresentation } from '../../src/levels/L4/presentation';
export { levelFourPresentation };

import { levelFivePresentation } from '../../src/levels/L5/presentation';
export { levelFivePresentation };

import { levelSixPresentation } from '../../src/levels/L6/presentation';
export { levelSixPresentation };

import { levelSevenPresentation } from '../../src/levels/L7/presentation';
export { levelSevenPresentation };

import { levelEightPresentation } from '../../src/levels/L8/presentation';
export { levelEightPresentation };

import { levelNinePresentation } from '../../src/levels/L9/presentation';
export { levelNinePresentation };

import { levelTenPresentation } from '../../src/levels/L10/presentation';
export { levelTenPresentation };

import { defaultViewConfig, type LevelViewConfig } from '../../src/presentation/levelViewConfig';
export { defaultViewConfig, LevelViewConfig };

import type { LevelPresentation } from '../../src/presentation/levelPresentation';
export { LevelPresentation };

import { levelViewSeams } from '../../src/render/levelViewSeams';
export { levelViewSeams };

export const {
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

export const registeredRules = [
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

export const registeredPresentations: readonly LevelPresentation[] = [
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

export const fileLists = new Map<string, string[]>();

export function files(dir: string): string[] {
  const cached = fileLists.get(dir);
  if (cached) return cached;
  const found = readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
  fileLists.set(dir, found);
  return found;
}

export let importEdges: ImportEdge[] | undefined;

export function architectureImportEdges(): ImportEdge[] {
  return (importEdges ??= srcImportEdges(process.cwd(), true));
}

export const singleLevelAllowlist = Object.fromEntries(Object.entries(levelSeams.hooks).map(([key, seam]) => [key, seam.reason]));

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

export const singleViewAllowlist: Record<string, string> = Object.fromEntries(
  Object.entries(levelViewSeams)
    .filter(([name]) => name.startsWith('presentation.'))
    .map(([name, seam]) => [name, seam.reason]),
);

export function seamLevelLabels(levels: readonly number[]): string[] {
  return levels.map(level => `L${level}`).sort();
}

export function assertOwnerSet(actual: readonly string[], declared: readonly number[], label: string): void {
  expect([...actual].sort(), label).toEqual(seamLevelLabels(declared));
}

export function assertCarCollectionWriterFixture(): void {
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

export function assertRuntimeValueAndWriteShapeFixture(): void {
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

export function levelSeamOwners(): { events: Map<string, Set<string>>; commands: Map<string, Set<string>>; preparationClaims: Set<string> } {
  const subscriptions = typedLevelEvents();
  expect(subscriptions.unresolved, 'event subscription names must resolve to literal values').toEqual([]);
  return {
    events: subscriptions.events,
    commands: typedLevelMethodCalls(process.cwd(), architectureProgram(), false),
    preparationClaims: typedPreparationEventClaims(),
  };
}

export function assertPolicyAllowlist(): void {
  expect(
    Object.values(singleLevelAllowlist).every(reason => reason.length > 20 && !reason.includes('\n')),
    'each exception needs a one-line justification',
  ).toBe(true);
}

export function assertPolicyFactoriesFixture(): void {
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

export const templateReasons = [
  /supplies its authored .+ campaign data or decision\./,
  /implement .+ as the level-owned mission lifecycle behavior\./,
  /value used for common timing, geometry or measurement arithmetic\./,
];

export function bindContractSeams(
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

export function singleLevelBooleanRules(): string[] {
  return singleLevelBooleans(booleanRulePaths(), registeredRules);
}

export function flattenedBooleans(value: unknown, prefix = '', output = new Map<string, boolean>()): Map<string, boolean> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'boolean') output.set(path, child);
    else flattenedBooleans(child, path, output);
  }
  return output;
}

export function flattenedCallables(value: unknown, prefix = '', output = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'function') output.add(path);
    else if (child && typeof child === 'object') flattenedCallables(child, path, output);
  }
  return output;
}

export function singleLevelViewFlags(): string[] {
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

export function singleLevelPresentationMethods(): string[] {
  const counts = new Map<string, number>();
  for (const presentation of registeredPresentations)
    for (const method of flattenedCallables(presentation)) counts.set(method, (counts.get(method) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count === 1)
    .map(([path]) => path)
    .sort();
}

export function presentationContractMethods(): string[] {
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

export function viewImplementation(checker: ts.TypeChecker, value: ts.Node): ts.Node {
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

export function assertLiteralRules(): void {
  expect(
    registeredRules.map(rule => rule.infected.focusRetention),
    'focus retention is one shared rule with only the declared per-level data variants',
  ).toEqual(['never', 'never', 'authored-or-same-target', 'authored-or-same-target', 'never', 'never', 'never', 'never', 'never', 'never']);
  const singletonValues = singleLevelLiterals(literalRulePaths(), registeredRules, singleLevelAllowlist);
  expect.soft(singletonValues, 'one-level enum values count as switches; defaults count for every level').toEqual([]);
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

export function assertStrategyContract(name: string, contract: ts.SourceFile, contractFile: string): ts.InterfaceDeclaration {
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
