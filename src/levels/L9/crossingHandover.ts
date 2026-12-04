/** The L9 → L10 crossing hand-over (the L9 package's `campaign.completed`): the crash takes the arsenal, the passengers shelter. */
import { catalog } from '../../data/actions/catalog';
import type { SimWorld } from '../../sim/root/SimWorld';
import { updateProgression } from '../../sim/progression/levelCommands';
import { clearProjectiles } from '../../sim/combat/levelCommands';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { CampaignSave } from '../../sim/progression/Campaign';
import { logSelectionFallback } from '../../sim/progression/selection';
import type { LevelNineCrash } from './LevelNineCrash';
import { l9Of } from './access';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords {
    /** L9 authored crash resume payload; the S7 handover clears this after committing L10. */
    l9Crash?: ReturnType<LevelNineCrash['save']>;
    /** The committed crash transaction (history only; never usable equipment or followers): where L10 starts, the carried
     *  corgi and researcher, the arsenal the crash took and the sheltered passengers. */
    crossingHandover?: {
      applied: true;
      checkpoint: 'cure-crash';
      anchor: Transform;
      corgi?: EntitySnapshot;
      researchCompanion?: EntitySnapshot;
      preCrashDurability: number;
      lostWeapons: string[];
      shelteredPassengers: EntitySnapshot[];
    };
  }
}

/** S7: commit once after the completed crawl, before saving or requesting navigation. */
export function commitCrossingHandover(save: CampaignSave, world: SimWorld): void {
  if (save.crossingHandover) return;
  const crash = l9Of(world.systems.missions);
  if (!crash?.state.finished) throw new Error('Crossing handover requires completed crawl');
  const player = world.entities.get(1)!;
  // PO 2026-11-19: the crash takes the axe too. L10 starts on foot with no weapon (fists);
  // the crash-site machete (equal to the axe) is the first story find. The axe still
  // rides the crawl and joins lostWeapons with the rest of the arsenal history.
  const lostWeapons = [
    ...new Set([
      ...save.ownedActions,
      ...(player.weapons?.LEFT.rack.map(s => s.id) ?? []),
      ...(player.weapons?.RIGHT.rack.map(s => s.id) ?? []),
    ]),
  ].filter(id => catalog[id]?.category !== 'ability');
  const passengerIds = crash.state.driving?.evacuated ?? save.transport?.occupants.filter(e => e.id !== 1).map(e => e.id) ?? [];
  const shelteredPassengers = passengerIds
    .map(id => world.getEntity(id) ?? save.transport!.occupants.find(e => e.id === id)!)
    .filter(e => e.health.current > 0 && !e.companion);
  const corgi = [...world.entities.iterate()].find(e => e.companion) ?? save.transport?.occupants.find(e => e.companion);
  const researchCompanion = crash.state.driving?.samId ? world.getEntity(crash.state.driving.samId) : undefined;
  save.crossingHandover = {
    applied: true,
    ...(corgi ? { corgi: structuredClone(corgi) } : {}),
    ...(researchCompanion && researchCompanion.health.current > 0 && !researchCompanion.infected
      ? { researchCompanion: structuredClone(researchCompanion) }
      : {}),
    checkpoint: 'cure-crash',
    anchor: { ...player.transform },
    preCrashDurability: crash.state.preCrashDurability,
    lostWeapons,
    shelteredPassengers: structuredClone(shelteredPassengers),
  };
  save.ownedActions = ['weapon.fists', ...save.ownedActions.filter(id => catalog[id]?.category === 'ability')];
  save.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] };
  if (save.selectedAction && save.selectedAction !== 'weapon.fists')
    logSelectionFallback(save.selectedAction, 'weapon.fists', 'scripted crossing arsenal loss');
  save.selectedAction = 'weapon.fists';
  save.completedLevels = Math.max(9, save.completedLevels);
  save.unlockedLevel = 10;
  delete save.pending;
  delete save.transport;
  delete save.l9Crash;
  if (world.systems.combat) {
    clearProjectiles(world.systems.combat);
    world.systems.combat.setLoadout(save.racks.LEFT, save.racks.RIGHT);
  }
  for (const e of [...world.entities.iterate()])
    if (e.pickup && 'actionId' in e.pickup) {
      world.entities.remove(e.id);
      world.spatial.delete(e.id);
    }
  if (world.systems.progression) {
    updateProgression(world.systems.progression, { pickups: [], campaign: structuredClone(save) });
  }
  // The L9 crawl clip is render-only state. Clear it with the other transient
  // player pose layers before L10 starts on foot.
  if (world.systems.player) world.systems.player.resetPose(world.tick);
  else if (player.survivor) {
    delete player.survivor.scriptedClip;
    delete player.survivor.knockdown;
    delete player.survivor.attack;
    player.survivor.animation = 'idle';
    player.survivor.animationTick = world.tick;
  }
  player.health.current = player.health.max;
}

/** Credits count living sheltered passengers after the committed crash transaction. */
export function crossingCreditSurvivors(save: CampaignSave): string[] | undefined {
  if (!save.crossingHandover || save.results?.L8?.survivors === undefined) return undefined;
  return save.crossingHandover.shelteredPassengers
    .filter(e => e.health.current > 0 && !e.infected && !e.infection)
    .flatMap(e => (e.civilian?.survivor?.key ? [e.civilian.survivor.key] : []));
}
