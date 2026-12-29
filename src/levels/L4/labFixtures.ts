/** Owns the level's authored Scene Lab staging through its production mission and ordinary world services. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec, LabFixtureHost } from '../../sim/level/labFixture';
import { applyCampaign } from '../../sim/progression/apply';
import { preset } from '../../sim/progression/Campaign';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.l4Convoy) {
    applyCampaign(world, preset('L4-default'));
    const mission = world.loadMission(resolveCampaignMission('L4', world.systems.districts!));
    mission.begin();
    if (
      spec.l4Convoy === 'parked' ||
      spec.l4Convoy === 'hold' ||
      spec.l4Convoy === 'pickup' ||
      spec.l4Convoy === 'tank' ||
      spec.l4Convoy === 'first-line'
    ) {
      for (let t = 0; t < 60 * 60 && mission.state.l4!.phase === 'convoy'; t++) world.update();
      if (mission.state.l4!.phase === 'convoy') throw new Error('L4 convoy did not arrive for parked fixture');
    }
    if (spec.l4Convoy === 'hold' || spec.l4Convoy === 'pickup' || spec.l4Convoy === 'tank' || spec.l4Convoy === 'first-line') {
      if (spec.l4Convoy === 'pickup' || spec.l4Convoy === 'first-line') {
        const q = mission.def.anchors['l4-quartermaster'];
        host.teleport(world.entities.get(1)!, { x: q.x, z: q.z + 1 });
      }
      mission.completeObjective('quartermaster');
      while (!mission.state.l4!.turnAt) world.update();
    }
    if (spec.l4Convoy === 'tank') {
      for (let t = 0; t < 120 * 60 && mission.state.l4!.tankPhase !== 'hold'; t++) world.update();
      if (mission.state.l4!.tankPhase !== 'hold') throw new Error('L4 tank did not reach its firing post');
    }
    if (spec.l4Convoy === 'first-line') {
      while (world.tick < mission.state.l4!.turnAt + 33 * 60) world.update();
    }
    for (const [i, id] of mission.state.l4!.convoyIds.entries()) host.vehicles.set(`convoy-${i}`, id);
  }
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L4 convoy, population, braking and unload controller on an uncropped Fairhaven layout. */
    l4Convoy?: boolean | 'parked' | 'hold' | 'pickup' | 'tank' | 'first-line';
  }
}
