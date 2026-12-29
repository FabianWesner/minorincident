import { dHypot } from '../../core/deterministicMath';
/** Owns authored scene-fixture staging, survivor admission and placement for this level. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec, LabFixtureHost, LevelSceneSpec } from '../../sim/level/labFixture';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
function stagePlacement(world: SimWorld, placement: NonNullable<LevelSceneSpec['l1Placement']>, host: LabFixtureHost): void {
  world.scenario = 'L1';
  const mission = world.loadMission(resolveCampaignMission('L1', world.systems.districts!));
  mission.begin();
  if (placement === 'shutter') {
    const door = mission.def.anchors['fire-bay-door'],
      inside = mission.def.anchors['fire-bay-trigger'];
    host.teleport(world.entities.get(1)!, inside);
    const dog = [...world.entities.iterate()].find(e => e.companion);
    if (!dog) throw new Error('L1 shutter fixture needs the companion');
    const dx = inside.x - door.x,
      dz = inside.z - door.z,
      length = dHypot(dx, dz);
    if (
      !world.solids.relocate(
        dog,
        { x: door.x - (dx / length) * 2, z: door.z - (dz / length) * 2, y: dog.transform.y },
        'scene.trailing-companion',
        2,
        false,
      )
    )
      throw new Error('L1 trailing companion placement blocked');
    mission.setGate('fire-shutter', false);
    if (mission.state.gates['fire-shutter']) throw new Error('L1 companion admission did not permit closure');
  }
}
export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.l1Placement) stagePlacement(world, spec.l1Placement, host);
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L1 start or fire-station closure with a trailing companion. */
    l1Placement?: 'start' | 'shutter';
  }
}
