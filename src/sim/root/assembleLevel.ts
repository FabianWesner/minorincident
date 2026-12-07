/** Owns campaign-level simulation assembly so the game and headless tools build the same world and mission. */
import type { DistrictLayout, LevelComposition } from '../../content/districts/types';
import { Combat } from '../combat/Combat';
import { resolveCampaignMission } from '../missions/campaignMission';
import { applyCampaign, campaignLoadout } from '../progression/apply';
import { reservedCampaignIds, type CampaignSave } from '../progression/Campaign';
import type { SandboxMissionId } from '../../core/ids';
import type { LevelId } from '../level/level';
import { assertSandboxMissionId, isLevelId, levelPackage } from '../level/levelRegistry';
import type { SimWorld } from './SimWorld';

export interface AssembleLevelOptions {
  readonly composition: LevelComposition;
  readonly layouts: DistrictLayout[];
  readonly seed: number;
  readonly campaign?: CampaignSave | null;
  readonly checkpoint?: string;
  readonly beforeBegin?: (world: SimWorld) => void;
  readonly afterComposition?: (world: SimWorld) => void;
  readonly begin?: boolean;
  readonly applyCampaign?: (world: SimWorld, campaign: CampaignSave) => void;
}

/** Applies carry-in, composition, campaign/rack, handover, mission and begin in the contract's order. */
export function assembleLevel(world: SimWorld, worldOptions: AssembleLevelOptions): void {
  const { composition, layouts } = worldOptions;
  const seed = worldOptions.seed;
  const id = composition.id;
  if (!isLevelId(id)) assertSandboxMissionId(id as SandboxMissionId);
  const pkg = levelPackage(id);
  const campaign = worldOptions.campaign;
  const carry = pkg?.campaign.carryIn?.(campaign) ?? { aftermath: null };
  world.loadComposition(
    composition,
    layouts,
    seed,
    carry.aftermath,
    carry.carriedSurvivors,
    carry.carriedCompanion,
    pkg ? reservedCampaignIds(pkg.id, campaign ?? undefined) : undefined,
  );
  worldOptions.afterComposition?.(world);
  world.systems.combat ??= new Combat(world, {
    name: id,
    survivor: true,
    combat: true,
    ground: { width: 100, depth: 100 },
    player: { ...world.entities.get(1)!.transform },
  });
  if (pkg && campaign) (worldOptions.applyCampaign ?? applyCampaign)(world, campaign);
  else if (pkg?.campaign.preset && !pkg.campaign.startsUnarmed) {
    const { size, LEFT, RIGHT } = campaignLoadout(pkg.campaign.preset(), pkg.id);
    world.systems.combat.rackCapacity = size;
    world.systems.combat.setLoadout(LEFT, RIGHT);
  }
  if (pkg) applyStartingRack(world, pkg.id);
  if (!pkg) {
    worldOptions.beforeBegin?.(world);
    return;
  }
  pkg.campaign.onLoaded?.(world);
  const mission = world.loadMission(resolveCampaignMission(pkg.id, world.systems.districts!));
  if (worldOptions.checkpoint) mission.loadCheckpoint(worldOptions.checkpoint);
  worldOptions.beforeBegin?.(world);
  if (worldOptions.begin !== false) world.systems.missions!.begin();
}

/** Enforces the one package-owned starting rack rule after any campaign reapplication. */
export function applyStartingRack(world: SimWorld, id: LevelId): void {
  if (levelPackage(id)?.campaign.startsUnarmed) world.systems.combat?.clearLoadout();
}
