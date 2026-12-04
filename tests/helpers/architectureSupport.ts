import {
  sharedRuntimeOwners,
  sharedRecordFields,
  stateRecordDeclarations,
  undeclaredSharedRuntimeFields,
} from './sharedRuntimeOwners';
export { sharedRuntimeOwners, sharedRecordFields, stateRecordDeclarations, undeclaredSharedRuntimeFields };

import { controllerSurfaces } from './controllerSurfaces';
export { controllerSurfaces };

import { sharedLevelCapabilities, hudCapabilities } from './levelCapabilityCatalog';
import { sharedLevelData } from './levelDataCatalog';
import { sharedRuntimeData } from './runtimeFieldCatalog';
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

import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
export { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync };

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
} from './levelPolicyImplementations';
export { booleanRulePaths, levelHookImplementations, literalRulePaths, singleLevelBooleans, singleLevelLiterals };

import {
  typedLevelMethodCalls,
  typedLevelFieldWriters,
  typedLevelEvents,
  typedHostMembers,
  registrySearchViolations,
} from './levelSeamSurfaceScanner';
import { handRolledClaimSlots, typedPreparationEventClaims, typedPreparationEvents, typedPreparationHooks } from './levelSeamClaimScanner';
import { typedInterfaceMemberOwners, typedNestedPolicyMemberOwners, typedWorldFlagOwners, typedLevelPackageMemberOwners, typedLevelCampaignMemberOwners } from './levelSeamContractScanner';
import { typedHostServiceCommands, typedServiceFieldSymbols } from './levelSeamViewScanner';
export { handRolledClaimSlots, typedPreparationEventClaims, typedPreparationEvents, typedPreparationHooks, typedHostServiceCommands, typedLevelMethodCalls, typedLevelFieldWriters, typedServiceFieldSymbols, typedLevelPackageMemberOwners, typedLevelCampaignMemberOwners, typedInterfaceMemberOwners, typedNestedPolicyMemberOwners, typedWorldFlagOwners, typedLevelEvents, typedHostMembers, registrySearchViolations };

import { ruleSentinels } from './ruleSentinels';
export { ruleSentinels };

import { entityFieldSymbols, entityFieldWriters, undeclaredEntityFields } from './entityFieldWriters';
export { entityFieldSymbols, entityFieldWriters, undeclaredEntityFields };

import { architectureProgram, architectureSourceFile, architectureRootSymbol } from './architectureProgram';
export { architectureProgram, architectureSourceFile, architectureRootSymbol };

import { levelSeams } from '../../src/sim/level/seams';
export { levelSeams };

import { describeCycle, forbiddenImportEdges, packageCycles, packageGraph, srcImportEdges, type ImportEdge } from './packageGraph';
import { walkFiles } from './walkFiles';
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
  const found = walkFiles(dir, ['.ts']);
  fileLists.set(dir, found);
  return found;
}

export let importEdges: ImportEdge[] | undefined;

export function architectureImportEdges(): ImportEdge[] {
  return (importEdges ??= srcImportEdges(process.cwd(), true));
}

export const singleLevelAllowlist = Object.fromEntries(Object.entries(levelSeams.hooks).map(([key, seam]) => [key, seam.reason]));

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

export function levelSeamOwners(): { events: Map<string, Set<string>>; commands: Map<string, Set<string>>; preparationClaims: Set<string> } {
  const subscriptions = typedLevelEvents();
  expect(subscriptions.unresolved, 'event subscription names must resolve to literal values').toEqual([]);
  return {
    events: subscriptions.events,
    commands: typedLevelMethodCalls(process.cwd(), architectureProgram(), false),
    preparationClaims: typedPreparationEventClaims(),
  };
}

export const templateReasons = [
  /supplies its authored .+ campaign data or decision\./,
  /implement .+ as the level-owned mission lifecycle behavior\./,
  /value used for common timing, geometry or measurement arithmetic\./,
];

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
