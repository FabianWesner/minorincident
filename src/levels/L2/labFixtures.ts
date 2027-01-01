/** Owns the level's authored Scene Lab staging through its production mission and ordinary world services. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec, LabFixtureHost } from '../../sim/level/labFixture';
import { applyCampaign } from '../../sim/progression/apply';
import { preset } from '../../sim/progression/Campaign';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
import { l2Of } from './access';
export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.l2Release) {
    world.scenario = 'L2';
    applyCampaign(world, preset('L2-default'));
    const mission = world.loadMission(resolveCampaignMission('L2', world.systems.districts!));
    mission.begin();
    if (!world.tick) world.update(); // The production release clock uses zero for "not opened".
    if (spec.l2Release !== 'start') l2Of(mission)!.completed('doors');
    if (spec.l2Release === 'bridge' || spec.l2Release === 'checkpoint') {
      host.teleport(world.entities.get(1)!, { x: -46.5, z: -39 });
      for (let i = 0; i < 20 * 60; i++) world.update();
    }
    const at = spec.actors?.find(a => a.kind === 'courier')?.at;
    if (at) host.teleport(world.entities.get(1)!, { x: at[0], z: at[1] });
    if (spec.l2Release === 'checkpoint') {
      l2Of(mission)!.advance();
      for (let i = 0; i < 60 && !mission.state.l2!.gateClosedAt; i++) world.update();
      if (!mission.state.l2!.gateClosedAt) throw new Error('L2 checkpoint fixture did not close its gates');
      // Hold the completed physical closure for inspection, before the normal
      // handover (`l2.checkpoint.holdS`) ends this scene. Combat and contact keep running.
      mission.state.l2!.phase = 'done';
      // Reuse production pursuers: the rescue has already filled its cap.
      // Fixture placement must retain identities/counts rather than add extras.
      const probes = world
        .requireInfected()
        .active.filter(e => e.health.current > 0 && !e.hidden)
        .slice(0, 2);
      for (const [i, id] of ['jamb-probe', 'panel-probe'].entries()) {
        const e = probes[i];
        if (!e) throw new Error('L2 checkpoint fixture needs two living pursuers');
        if (!world.solids.relocate(e, { x: i ? 81.9 : 83.107, y: 0.7, z: 37 }, 'scene.l2-gate-probe', 0, false))
          throw new Error('L2 gate probe placement blocked');
        world.requireInfected().rush(e.id, world.entities.get(1)!.transform, world.tick + 600);
        host.registerActor(id, e);
      }
    }
  }
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L2 start, market release, or bridge arrival after 20 s of rescue simulation. */
    l2Release?: boolean | 'start' | 'bridge' | 'checkpoint';
  }
}
