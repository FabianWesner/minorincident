import { test } from 'vitest';
import * as support from '../architectureSupport';
const { architectureProgram, bindContractSeams, entityFieldSymbols, expect, levelSeams, levelViewSeams, sharedLevelData, sharedRecordFields, sharedRuntimeData, sharedRuntimeOwners, stateRecordDeclarations, templateReasons, typedLevelFieldWriters, typedServiceFieldSymbols, undeclaredSharedRuntimeFields } = support;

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
});
