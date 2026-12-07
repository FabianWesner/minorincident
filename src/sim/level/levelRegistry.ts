/**
 * The level registry: the one place shared code looks up a level package by id. The composition roots install it by
 * importing src/levels/install (main.ts, the Vitest setup, tools/sim-runner). Looking up a level id before that is a
 * loud error, never a silent fall-back to default behaviour.
 */
import type { SandboxMissionId } from '../../core/ids';
import { levelIds, nextLevel, isLevelId, type LevelId, type CampaignOrder, type LevelPackage } from './level';
import { dialogue } from '../../data/dialogue';
import type { AnyTickFields } from '../../core/ticks';
export let entityTickContributions: readonly AnyTickFields[] = [];
import { registerBarricadeTraits } from '../../data/barricades';
import { catalogueLevel, levelSeams, type CatalogueLevel } from './seams';
import { defaultLevelRules } from './levelRules';

let packages: Readonly<Record<LevelId, LevelPackage>> | null = null;
const orderPadPackage = {
  id: 'LEVEL_ORDER_PAD',
  title: '',
  rules: defaultLevelRules,
  mission: () => { throw new Error('The inert level-order pad cannot be played'); },
  createController: () => null,
  campaign: {},
} as unknown as LevelPackage;

export function registerLevels(all: Readonly<{ [Id in LevelId]: LevelPackage<Id> }>): void {
  packages = all;
  entityTickContributions = levelPackages().map(pkg => pkg.entityTicks ?? {});
  for (const pkg of levelPackages()) Object.assign(dialogue, pkg.dialogue);
  registerBarricadeTraits(levelPackages().map(pkg => pkg.barricadeTraits ?? {}));
}

export { isLevelId } from './level';

export function parseLevelId(id: unknown): LevelId {
  if (!isLevelId(id)) throw new Error(`Unknown level id: ${String(id)}`);
  return id;
}

/** Simulation boundary check for callers that explicitly classify an id as sandbox-owned. */
export function assertSandboxMissionId(id: SandboxMissionId): SandboxMissionId {
  if (isLevelId(id)) throw new Error(`Sandbox mission id overlaps registered level: ${id}`);
  return id;
}

/** Every registered level package (in level order). */
export function levelPackages(): CampaignOrder<readonly LevelPackage[]> {
  if (!packages) throw new Error('level registry not installed: import src/levels/install first');
  return levelIds.map(id => isLevelId(id) ? packages![id] : orderPadPackage) as unknown as CampaignOrder<readonly LevelPackage[]>;
}

/** The package of a level id; undefined for any other scenario or mission id (fixtures, sandboxes). */
export function levelPackage<const Id extends LevelId>(id: Id | SandboxMissionId | null | undefined): LevelPackage<Id> | undefined {
  if (!isLevelId(id)) return undefined;
  if (!packages) throw new Error(`level registry not installed (looking up ${id}): import src/levels/install first`);
  return packages[id] as LevelPackage<Id>;
}

/** Validate an untrusted or widened id before resolving its package. */
export function levelPackageOf(id: string | null | undefined): LevelPackage | undefined {
  return isLevelId(id) ? levelPackage(id) : undefined;
}

/** Navigation boundary for an untrusted or sandbox id. */
export function nextLevelOf(id: string | null | undefined): LevelId | undefined {
  return isLevelId(id) ? nextLevel(id) : undefined;
}

/** Resolve a declared single-supplier package member for one of its declared readers. */
type CampaignMember = { [K in keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners]: typeof levelSeams.controllerContracts.LevelCampaign.memberOwners[K] extends { readingLevels: unknown } ? K : never }[keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners];
type PackageMember = { [K in keyof typeof levelSeams.packageMembers]: typeof levelSeams.packageMembers[K] extends { readingLevels: unknown } ? K : never }[keyof typeof levelSeams.packageMembers];
type DeclaredMember = PackageMember | CampaignMember;
type DeclaredValue<K extends DeclaredMember> = K extends CampaignMember
  ? LevelPackage['campaign'][K & keyof LevelPackage['campaign']]
  : K extends keyof LevelPackage ? LevelPackage[K] : never;
export function declaredSupplier<K extends DeclaredMember>(member: K, reader: LevelId): DeclaredValue<K> | undefined {
  const packageSeam = levelSeams.packageMembers[member as PackageMember];
  const campaignMember = packageSeam === undefined;
  const seam = packageSeam ?? levelSeams.controllerContracts.LevelCampaign.memberOwners[member as CampaignMember];
  if (!('readingLevels' in seam)) throw new Error(`Missing declared readers for ${String(member)}`);
  const readers = seam.readingLevels as unknown as readonly (CatalogueLevel | LevelId)[] | 'any';
  if (readers !== 'any' && !readers.some(candidate => candidate === reader || typeof candidate === 'number' && catalogueLevel(candidate) === reader)) return undefined;
  const suppliers = levelPackages().filter(candidate => (campaignMember ? candidate.campaign?.[member as keyof typeof candidate.campaign] : candidate[member as keyof LevelPackage]) !== undefined);
  if (suppliers.length !== 1) throw new Error(`Expected exactly one ${String(member)} supplier; found ${suppliers.length}`);
  const owners = seam.levels as unknown as readonly CatalogueLevel[];
  const supplier = suppliers[0]!;
  if (!owners.some(owner => catalogueLevel(owner) === supplier.id)) throw new Error(`Undeclared ${String(member)} supplier: ${supplier.id}`);
  return (campaignMember ? supplier.campaign[member as keyof LevelPackage['campaign']] : supplier[member as keyof LevelPackage]) as DeclaredValue<K>;
}
