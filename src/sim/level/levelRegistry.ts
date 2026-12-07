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
type CampaignMember = { [K in keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners]: typeof levelSeams.controllerContracts.LevelCampaign.memberOwners[K] extends { readingLevels: unknown } ? K : never }[keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners];
type PackageMember = { [K in keyof typeof levelSeams.packageMembers]: typeof levelSeams.packageMembers[K] extends { readingLevels: unknown } ? K : never }[keyof typeof levelSeams.packageMembers];
type DeclaredMember = PackageMember | CampaignMember;
type DeclaredValue<K extends DeclaredMember> = K extends CampaignMember
  ? LevelPackage['campaign'][K & keyof LevelPackage['campaign']]
  : K extends keyof LevelPackage ? LevelPackage[K] : never;
type DeclaredSupplierResult<K extends DeclaredMember, P extends boolean> = P extends true ? LevelPackage : DeclaredValue<K>;
export function declaredSupplier<K extends DeclaredMember, P extends boolean = false>(member: K, reader: LevelId, resolvePackage?: P): DeclaredSupplierResult<K, P> | undefined {
  const packageSeam = levelSeams.packageMembers[member as PackageMember];
  const campaignMember = packageSeam === undefined;
  const seam = packageSeam ?? levelSeams.controllerContracts.LevelCampaign.memberOwners[member as CampaignMember];
  if (!('readingLevels' in seam)) throw new Error(`Missing declared readers for ${String(member)}`);
  const readers = seam.readingLevels as readonly (number | LevelId)[] | 'any';
  if (readers !== 'any' && !readers.some(candidate => candidate === reader || candidate === writeLevelNumber(levelNumber(reader)))) return undefined;
  const suppliers = levelPackages().filter(candidate => (campaignMember ? candidate.campaign[member as keyof typeof candidate.campaign] : candidate[member as keyof LevelPackage]) !== undefined);
  if (suppliers.length !== 1) throw new Error(`Expected exactly one ${String(member)} supplier; found ${suppliers.length}`);
  const owners: readonly number[] = seam.levels;
  if (!owners.includes(writeLevelNumber(levelNumber(suppliers[0].id)))) throw new Error(`Undeclared ${String(member)} supplier: ${suppliers[0].id}`);
  if (resolvePackage) return suppliers[0] as DeclaredSupplierResult<K, P>;
  return (campaignMember ? suppliers[0].campaign[member as keyof LevelPackage['campaign']] : suppliers[0][member as keyof LevelPackage]) as DeclaredSupplierResult<K, P>;
}
