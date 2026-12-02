/** Owns campaign-level simulation assembly so the game and headless tools build the same world and mission. */
import type { DistrictLayout, LevelComposition } from '../../content/districts/types';
import { Combat } from '../combat/Combat';
import { resolveCampaignMission } from '../missions/campaignMission';
import { applyCampaign, campaignLoadout } from '../progression/apply';
import { preset, reservedCampaignIds, type CampaignSave } from '../progression/Campaign';
import type { LevelCarryIn, LevelId } from '../level/level';
import { levelPackage } from '../level/levelRegistry';
import type { SimWorld } from './SimWorld';

export interface AssembleLevelOptions {
  readonly composition: LevelComposition;
  readonly layouts: DistrictLayout[];
  readonly seed: number;
  readonly campaign?: CampaignSave | null;
  readonly layoutLevel?: LevelId;
  readonly checkpoint?: string;
  readonly beforeBegin?: (world: SimWorld) => void;
  readonly afterComposition?: (world: SimWorld) => void;
  readonly begin?: boolean;
  readonly applyCampaign?: (world: SimWorld, campaign: CampaignSave) => void;
}
interface AssembleLayoutsOptions {
  readonly layoutLevel: LevelId;
  readonly layouts: DistrictLayout[];
  readonly aftermath?: LevelCarryIn['aftermath'];
}

/** Applies carry-in, composition, campaign/rack, handover, mission and begin in the contract's order. */
export function assembleLevel(world: SimWorld, options: AssembleLevelOptions): void;
export function assembleLevel(world: null, options: AssembleLayoutsOptions): DistrictLayout[];
export function assembleLevel(world: SimWorld | null, options: AssembleLevelOptions | AssembleLayoutsOptions): void | DistrictLayout[] {
  if (!world) {
    const layoutOptions = options as AssembleLayoutsOptions;
    const prepare = levelPackage(layoutOptions.layoutLevel)?.hooks?.layout?.prepare;
    return prepare ? prepare(layoutOptions.layouts, layoutOptions.aftermath ?? null) : layoutOptions.layouts;
  }
  const worldOptions = options as AssembleLevelOptions;
  const { composition, layouts } = worldOptions;
  const seed = worldOptions.seed;
  const id = composition.id as LevelId;
  const pkg = levelPackage(id);
  const campaign = worldOptions.campaign;
  const carry = pkg?.campaign.carryIn?.(campaign) ?? { aftermath: null };
  const layoutPkg = levelPackage(worldOptions.layoutLevel ?? id);
  const layoutCarry =
    worldOptions.layoutLevel && worldOptions.layoutLevel !== id
      ? (layoutPkg?.campaign.carryIn?.(campaign ?? layoutPkg.campaign.preset?.())?.aftermath ?? null)
      : carry.aftermath;
  world.loadComposition(
    composition,
    layouts,
    seed,
    carry.aftermath,
    carry.carriedSurvivors,
    carry.carriedCompanion,
    pkg ? reservedCampaignIds(id, campaign ?? undefined) : undefined,
    worldOptions.layoutLevel,
    layoutCarry,
  );
  worldOptions.afterComposition?.(world);
  world.combat ??= new Combat(world, {
    name: id,
    survivor: true,
    combat: true,
    ground: { width: 100, depth: 100 },
    player: { ...world.entities.get(1)!.transform },
  });
  if (campaign) (worldOptions.applyCampaign ?? applyCampaign)(world, campaign);
  else if (pkg && !pkg.campaign.startsUnarmed) {
    const { size, LEFT, RIGHT } = campaignLoadout(preset(`${id}-default`), id);
    world.combat.rackCapacity = size;
    world.combat.setLoadout(LEFT, RIGHT);
  }
  applyStartingRack(world, id);
  if (!pkg) {
    worldOptions.beforeBegin?.(world);
    return;
  }
  pkg.campaign.onLoaded?.(world);
  const mission = world.loadMission(resolveCampaignMission(id, world.districts!));
  if (worldOptions.checkpoint) mission.loadCheckpoint(worldOptions.checkpoint);
  worldOptions.beforeBegin?.(world);
  if (worldOptions.begin !== false) world.missions!.begin();
}

/** Enforces the one package-owned starting rack rule after any campaign reapplication. */
export function applyStartingRack(world: SimWorld, id: LevelId): void {
  if (levelPackage(id)?.campaign.startsUnarmed) world.combat?.clearLoadout();
}
