import { typedLevelFieldWriters } from '../../helpers/architecture/levelSeamSurfaceScanner';
import { typedServiceFieldSymbols } from '../../helpers/architecture/levelSeamViewScanner';
import { bindContractSeams } from '../../helpers/architecture/contractSeamBindings';
import { beforeAll, test } from 'vitest';
import * as support from '../../helpers/architecture/architectureSupport';
const { architectureProgram, entityFieldSymbols, expect, levelSeams, levelViewSeams, sharedLevelData, sharedRecordFields, sharedRuntimeData, sharedRuntimeOwners, stateRecordDeclarations, templateReasons, undeclaredSharedRuntimeFields } = support;
import { runtimeFieldSeams } from '../../../src/sim/level/runtimeFieldSeams';
import { staleLevelFieldDeclarations } from '../../helpers/architecture/levelFieldDeclarations';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

// Building the whole-repo program takes ~20 s on the 4-vCPU runners; keep it out of the test's own 30 s budget.
beforeAll(() => {
  architectureProgram();
}, 120_000);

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
  // Level-declared records are enforced by the declaration-location read guard.
  const sharedDeclarations = Object.fromEntries(Object.entries(declarations).filter(([field]) => !field.startsWith('src/levels/')));
  const auditedOwners = new Map([...runtimeOwners].filter(([field]) => !neutralFields.has(field) && !field.startsWith('src/levels/')));
  expect(
    undeclaredSharedRuntimeFields(auditedOwners, stateRecordDeclarations(auditedOwners, sharedDeclarations), runtimeOwners.singleValueFields),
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
  const levelKeys = Object.keys(runtimeFieldSeams).filter(name => name.startsWith('src/levels/'));
  expect(staleLevelFieldDeclarations(program, levelKeys)).toEqual([]);
  const missing = ['src/levels/L9/durability.ts:VehicleState.removedField', 'src/levels/L9/missing.ts:VehicleState.floor', 'src/levels/L9/durability.ts:RemovedType.floor'];
  expect(staleLevelFieldDeclarations(program, missing)).toEqual(missing);
  const root = mkdtempSync(resolve(tmpdir(), 'level-field-stale-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L9'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Vehicle { shared: number }');
    writeFileSync(resolve(root, 'src/levels/L9/augment.ts'), "import '../../types'; declare module '../../types' { interface Vehicle { owned: number } }");
    const fixture = architectureProgram(root, ['src/types.ts', 'src/levels/L9/augment.ts']);
    const owned = 'src/levels/L9/augment.ts:Vehicle.owned';
    const shared = 'src/levels/L9/augment.ts:Vehicle.shared';
    expect(staleLevelFieldDeclarations(fixture, [owned, shared], root)).toEqual([shared]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
