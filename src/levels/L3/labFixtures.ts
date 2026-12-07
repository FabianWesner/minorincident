import { ArmyCheckpointBoom } from './ArmyCheckpointBoom';
import { SimPhase } from '../../core/EventBus';
/** Owns the level's authored Scene Lab staging through its production mission and ordinary world services. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec } from '../../sim/level/labFixture';
import { applyCampaign } from '../../sim/progression/apply';
import { preset } from '../../sim/progression/Campaign';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
import { missionControls } from '../../sim/missions/controls';
import { l3, l3Anchors, l3PopulationCount } from './data';
import { l3BaseCollision } from './collision';
export function setupFixture(world: SimWorld, spec: LabFixtureSpec): void {
  if (spec.l3Rendezvous) {
    world.scenario = 'L3';
    world.requireInfected().excludeInfected(l3BaseCollision);
    applyCampaign(world, preset('L3-default'));
    const mission = world.loadMission(resolveCampaignMission('L3', world.systems.districts!));
    mission.begin();
    mission.completeObjective('armory');
    mission.completeObjective('defend');
    const state = mission.state.l3!,
      api = missionControls(world);
    state.pending = [];
    state.waves = [];
    state.populated = [true, true, true];
    state.finalePacks = l3.finale.packs.map(p => l3PopulationCount(p[1]));
    // Distinct clear road positions: stacking ten capsules at one point can reject a teleport
    // and strand an officer back at the station, correctly preventing the boom from closing.
    for (const [i, id] of state.officerIds.entries())
      api.teleport(id, { x: l3.map.zoneX + 5 + Math.floor(i / 3) * 1.4, z: ((i % 3) - 1) * 1.4 });
    for (const e of world.entities.iterate()) if (e.companion) api.teleport(e.id, { x: l3.map.zoneX + 3, z: 2 });
    api.teleport('player', { x: l3Anchors['l3-zone'][0], z: 0 });
    const ai = world.systems.infected!,
      cap = ai.population.cap;
    for (let x = l3.finale.barrierX - 0.8; x > l3.finale.barrierX - 30 && ai.population.room('ceiling', { cap }) > 0; x -= 0.8) {
      for (let z = -9; z <= 9 && ai.population.room('ceiling', { cap }) > 0; z += 0.8) {
        if (!ai.infectedNav.clear(x, z, 0.35)) continue;
        const id = ai.spawn('infected.runner', { x, z });
        ai.rush(id, { x: l3.finale.barrierX + 2, z: 0 }, world.tick + 121 * 60);
      }
    }
  }
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L3 rendezvous, rescued group and full authored finale crowd. */
    l3Rendezvous?: boolean;
  }
}

/** The authored boom admits the courier and followers before closing, including bystander clearance. */
export function setupArmyBoom(world: SimWorld, config: { x: number; z?: number; closed?: boolean } | undefined, closed: (tick: number) => void): ArmyCheckpointBoom | null {
  const boom = config ? new ArmyCheckpointBoom(world, config.x, config.z) : null;
  if (!boom) return null;
  let closedAt = config?.closed ? world.tick : 0;
  boom.set(!!config?.closed);
  world.events.on('sim.tick', () => {
    if (closedAt || config?.closed) return;
    const ids = [1, ...[...world.entities.iterate()].filter(e => e.civilian?.ally?.follow && !e.infection).map(e => e.id)];
    if (boom.ready(ids) || (boom.clearBystanders(ids), boom.ready(ids))) {
      closedAt = world.tick;
      closed(closedAt);
      boom.set(true);
    }
  }, SimPhase.missions);
  return boom;
}
