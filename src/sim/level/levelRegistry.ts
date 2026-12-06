/**
 * The level registry: the one place shared code looks up a level package by id. The composition roots install it by
 * importing src/levels/install (main.ts, the Vitest setup, tools/sim-runner). Looking up a level id before that is a
 * loud error, never a silent fall-back to default behaviour.
 */
import type { SandboxMissionId } from '../../core/ids';
import { levelIds, levelNumber, writeLevelNumber, nextLevel, type LevelId, type CampaignOrder, type LevelPackage } from './level';
import { dialogue } from '../../data/dialogue';
import type { AnyTickFields } from '../../core/ticks';
export let entityTickContributions: readonly AnyTickFields[] = [];
import { registerBarricadeTraits } from '../../data/barricades';
import { levelSeams } from './seams';

let packages: Readonly<Record<LevelId, LevelPackage>> | null = null;

export function registerLevels(all: Readonly<{ [Id in LevelId]: LevelPackage<Id> }>): void {
  packages = all;
  entityTickContributions = levelIds.map(id => all[id].entityTicks ?? {});
  for (const id of levelIds) Object.assign(dialogue, all[id].dialogue);
  registerBarricadeTraits(levelIds.map(id => all[id].barricadeTraits ?? {}));
}

export function isLevelId(id: unknown): id is LevelId {
  return typeof id === 'string' && (levelIds as unknown as readonly string[]).includes(id);
}

export function parseLevelId(id: unknown): LevelId {
  if (!isLevelId(id)) throw new Error(`Unknown level id: ${String(id)}`);
  return id;
}

/** Every registered level package (in level order). */
export function levelPackages(): CampaignOrder<LevelPackage> {
  if (!packages) throw new Error('level registry not installed: import src/levels/install first');
  return levelIds.map(id => packages![id]) as unknown as CampaignOrder<LevelPackage>;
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
type CampaignMember = keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners;
type DeclaredMember = keyof typeof levelSeams.packageMembers | CampaignMember;
type DeclaredValue<K extends DeclaredMember> = K extends CampaignMember
  ? LevelPackage['campaign'][K & keyof LevelPackage['campaign']]
  : K extends keyof LevelPackage ? LevelPackage[K] : never;
export function declaredSupplier<K extends DeclaredMember>(member: K, reader: LevelId): DeclaredValue<K> | undefined {
  const campaignMember = member in levelSeams.controllerContracts.LevelCampaign.memberOwners;
  const seam = campaignMember ? levelSeams.controllerContracts.LevelCampaign.memberOwners[member as CampaignMember] : levelSeams.packageMembers[member as keyof typeof levelSeams.packageMembers];
  const readers: readonly number[] | undefined = 'readingLevels' in seam ? seam.readingLevels : undefined;
  if (readers && !readers.includes(writeLevelNumber(levelNumber(reader)))) return undefined;
  let supplier: LevelPackage | undefined, supplierCount = 0;
  for (const candidate of levelPackages()) {
    if ((campaignMember ? candidate.campaign[member as keyof typeof candidate.campaign] : candidate[member as keyof LevelPackage]) === undefined) continue;
    supplier = candidate;
    supplierCount++;
  }
  if (supplierCount !== 1 || !supplier) throw new Error(`Expected exactly one ${String(member)} supplier; found ${supplierCount}`);
  const owners: readonly number[] = seam.levels;
  if (!owners.includes(writeLevelNumber(levelNumber(supplier.id)))) throw new Error(`Undeclared ${String(member)} supplier: ${supplier.id}`);
  return (campaignMember ? supplier.campaign[member as keyof LevelPackage['campaign']] : supplier[member as keyof LevelPackage]) as DeclaredValue<K>;
}
