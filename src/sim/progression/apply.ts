import { isLevelId, levelPackage } from '../level/levelRegistry';
import { type LevelId } from '../level/level';
import { actionTraits, catalog } from '../../data/actions/catalog';
import type { ActionDef } from '../../data/actions/schema';
import type { SimWorld } from '../root/SimWorld';
import { gearTier, modifiers, powerScore, type CampaignSave } from './Campaign';
import { restoreSelectedAction } from './selection';
import { transactArsenal } from './arsenal';
import { storedCampaign } from './levelNumberCodec';
export { restoreSelectedAction } from './selection';
/** Materialize once at a level/loadout boundary, never in a simulation/render tick. */
function modifiedActions(save: CampaignSave): Record<string, ActionDef> {
  const m = modifiers(save),
    defs: Record<string, ActionDef> = {},
    bottomlessRanged = !!levelPackage(save.unlockedLevel)?.campaign.bottomlessRanged;
  for (const original of Object.values(catalog)) {
    const d = structuredClone(original);
    if (d.bottomless || (bottomlessRanged && d.category === 'ranged' && !d.fuel)) {
      d.magazine = 0;
      d.reloadTime = 0;
      d.upgradeHooks = d.upgradeHooks.filter(h => h !== 'magazine' && h !== 'reloadTime');
    }
    if (d.category === 'melee') d.damage *= 1 + m.melee;
    // A magazine upgrade never gives a weapon without ammunition (the E21 handgun: 00 §6.1) a magazine and reload.
    if (d.category === 'ranged' && d.magazine > 0) {
      d.magazine += m.magazine;
      d.reloadTime *= Math.max(0.5, 1 - m.reload);
    }
    if (d.category === 'throwable') {
      if (d.charges > 0) d.charges += m.charges;
      if (d.splash) d.splash.radius *= 1 + m.radius;
      if (d.effect) d.effect.radius *= 1 + m.radius;
    }
    d.knockback *= 1 + m.knockback;
    if (d.perkDamage) d.damage *= 1 + d.perkDamage * save.upgrades.filter(id => id.startsWith('upgrade.perk.')).length;
    if (d.upgradeStatus && save.upgrades.includes(d.upgradeStatus.upgrade)) d.status = { ...d.upgradeStatus.status };
    defs[d.id] = d;
  }
  return defs;
}
export function applyCampaign(world: SimWorld, save: CampaignSave): void {
  const campaign = world.level?.campaign;
  campaign?.normalizeSave?.(save);
  if (!world.systems.player) throw new Error('Progression needs a survivor');
  // The campaign's difficulty owns the live world (level select, checkpoint restore and restart keep it).
  world.difficulty = save.difficulty === 'hard' ? 'hard' : 'simple';
  campaign?.applyCarried?.(world, save);
  const m = modifiers(save),
    player = world.systems.player;
  world.systems.progression = {
    pickups: [],
    campaign: structuredClone(save),
    powerScore: powerScore(save),
    arsenal: { apply: (add, remove) => transactArsenal(world, add, remove) },
    snapshot() {
      return {
        pickups: [...this.pickups],
        ...(this.campaign ? { campaign: storedCampaign(structuredClone(this.campaign)) } : {}),
        ...(this.powerScore !== undefined ? { powerScore: this.powerScore } : {}),
      };
    },
  };
  player.entity.health.max = 100 + m.health;
  player.entity.health.current = player.entity.health.max;
  player.progressionSpeed = (4.5 + m.speed) / 4.5;
  player.select(save.character, gearTier(save));
  if (world.systems.vehicles) {
    world.systems.vehicles.progressionArmor = m.ramArmor;
    world.systems.vehicles.progressionBoost = 1 + m.boost;
  }
  if (world.systems.combat) {
    const startLevel = isLevelId(world.scenario) ? world.scenario : save.unlockedLevel;
    if (!startLevel) throw new RangeError(`Invalid campaign level ${save.unlockedLevel}`);
    const { size, LEFT, RIGHT } = campaignLoadout(save, startLevel);
    save.racks = { LEFT: [...LEFT], RIGHT: [...RIGHT] };
    world.systems.progression.campaign!.racks = { LEFT: [...LEFT], RIGHT: [...RIGHT] };
    for (const id of [...LEFT, ...RIGHT]) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
    world.systems.progression.campaign!.ownedActions = [...save.ownedActions];
    world.systems.combat.rackCapacity = size;
    world.systems.combat.actionDefinitions = modifiedActions(save);
    world.systems.combat.setLoadout(LEFT, RIGHT);
    const ranged = RIGHT.find(id => catalog[id]?.category === 'ranged');
    const melee = [...LEFT].filter(id => catalog[id]?.category === 'melee' && !catalog[id].bareHands);
    const fallback = ranged ?? melee.sort((a, b) => catalog[b].tier - catalog[a].tier)[0] ?? 'weapon.fists';
    save.selectedAction = restoreSelectedAction(world.systems.combat.runner.loadout, {
      ...save,
      selectedAction: carriedSelection(save.selectedAction, [...LEFT, ...RIGHT]) ?? fallback,
    });
    world.systems.progression.campaign!.selectedAction = save.selectedAction;
    if (save.settings.aimAssist) world.systems.combat.assist.setting = save.settings.aimAssist;
  }
}
/** Materialize the authored start racks; carried weapons and save selection do not change a level's opening set. */
export function campaignLoadout(
  save: Pick<CampaignSave, 'ownedActions' | 'racks'>,
  level: LevelId,
): { size: number; LEFT: string[]; RIGHT: string[] } {
  const campaign = levelPackage(level)?.campaign;
  if (!campaign) throw new RangeError(`Invalid campaign level ${level}`);
  const authored = campaign.startRack;
  // A level may keep a deliberately unarmed save unarmed at its boundary. Authored campaign arsenals still apply to
  // ordinary saves that own any other weapon.
  if (campaign.keepsUnarmed && save.ownedActions.every(unarmed)) {
    const LEFT = save.racks.LEFT.filter(unarmed);
    const RIGHT = save.racks.RIGHT.filter(unarmed);
    return {
      size: Math.max(campaign.rackSize, LEFT.length, RIGHT.length),
      LEFT: LEFT.length ? LEFT : ['weapon.fists'],
      RIGHT: RIGHT.length ? RIGHT : ['weapon.kick'],
    };
  }
  const LEFT = [...authored.LEFT],
    RIGHT = [...authored.RIGHT];
  if (!LEFT.length) LEFT.push('weapon.fists');
  if (!RIGHT.length) RIGHT.push('weapon.kick');
  for (const side of ['LEFT', 'RIGHT'] as const)
    for (const id of save.racks[side]) {
      if (catalog[id]?.category === 'ability') (side === 'LEFT' ? LEFT : RIGHT).push(id);
    }
  const size = Math.max(campaign.rackSize, LEFT.length, RIGHT.length);
  return { size, LEFT, RIGHT };
}
/** The courier's innate unarmed moves: the fists and the kick. */
function unarmed(id: string): boolean {
  const def = actionTraits(id);
  return !!def && (!!def.bareHands || !!def.kick);
}
/** PO 12-17 ("I should start the level with exactly the same weapon I used in the previous level ... Do not switch the
 * weapon from one level to another"): the weapon selected when the previous level ended (or the save was written), when the
 * new racks still hold it; else one of the same category (the rack's first gun for a gun, the strongest melee for melee); else undefined
 * (the level's default: its ranged weapon, then its best melee). Story removals (L8 launcher handover, L9 bridge loss,
 * L10 fists restart) already rewrote `selectedAction` or the racks before this runs. */
export function carriedSelection(selected: string | undefined, rack: readonly string[]): string | undefined {
  if (!selected || !catalog[selected]) return undefined;
  if (rack.includes(selected)) return selected;
  const category = catalog[selected].category;
  if (category !== 'melee' && category !== 'ranged') return undefined;
  const same = rack.filter(id => catalog[id]?.category === category && !catalog[id].bareHands && !actionTraits(id)?.kick);
  // A ranged weapon keeps the level's rack order (its default gun); a melee one takes the strongest melee left.
  return category === 'ranged' ? same[0] : same.sort((a, b) => catalog[b].tier - catalog[a].tier || a.localeCompare(b))[0];
}
