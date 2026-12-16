/** Owns authored scene-fixture staging, survivor admission and placement for this level. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { LabFixtureSpec, LabFixtureHost, LabFixtureActor, LevelSceneSpec } from '../../sim/level/labFixture';
import { applyCampaign } from '../../sim/progression/apply';
import { preset } from '../../sim/progression/Campaign';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
import type { Mission } from '../../sim/missions/Mission';
import type { Point } from '../../content/districts/types';
import { l5Of } from './access';
function stageAftermath(
  world: SimWorld,
  l5: NonNullable<LevelSceneSpec['l5Aftermath']>,
  player: EntitySnapshot,
  courier: LabFixtureActor | undefined,
  host: LabFixtureHost,
): void {
  world.scenario = 'L5';
  applyCampaign(world, preset('L5-default'));
  const mission = world.loadMission(resolveCampaignMission('L5', world.systems.districts!));
  mission.begin();
  mission.completeObjective('emerge');
  l5Of(mission)!.advance();
  // Fixture setup uses the shipped discovery interaction, then restores its checkpoint.
  for (const key of l5.found) {
    const ring = mission.def.anchors[`l5-ring-${key}`];
    if (!ring) throw new Error(`Unknown L5 survivor ${key}`);
    Object.assign(player.transform, ring);
    world.physics.playerBody!.setTranslation(player.transform, true);
    for (let tick = 0; tick < 61; tick++) world.update();
  }
  if (l5.found.length) mission.restore(`survivor-${l5.found.length}`);
  mission.state.subtitle = null;
  // Radar QA: survivors whose sign of life was heard earlier (the persistent voice mark), without walking there.
  for (const key of l5.heard ?? []) {
    const row = mission.state.l5!.survivors.find(r => r.key === key);
    if (!row) throw new Error(`Unknown L5 survivor ${key}`);
    row.cueAt = Math.max(1, world.tick);
  }
  // Isolate discovery and fear from unrelated infected elsewhere in Fairhaven.
  const alphaId = l5.alphaAt ? world.requireInfected().active.find(e => e.archetype === 'infected.alpha')?.id : undefined;
  for (const infected of [...world.requireInfected().active]) if (infected.id !== alphaId) world.requireInfected().release(infected);
  if (courier?.at) {
    Object.assign(player.transform, { x: courier.at[0], z: courier.at[1] });
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, player.transform.x, player.transform.z);
  }
  stageFollowers(world, l5, mission, player, host);
  if (l5.metroIngress) stageMetroIngress(world, mission, player);
}
function stageFollowers(
  world: SimWorld,
  l5: NonNullable<LevelSceneSpec['l5Aftermath']>,
  mission: Mission,
  player: EntitySnapshot,
  host: LabFixtureHost,
): void {
  for (const [i, r] of mission.state.l5!.survivors.filter(r => r.status === 'following').entries()) {
    const e = world.entities.get(r.id)!;
    const hp = l5.health?.[r.key];
    if (hp !== undefined) {
      if (!Number.isFinite(hp) || hp < 0 || hp > e.health.max) throw new RangeError(`Invalid L5 fixture health for ${r.key}`);
      e.health.current = hp;
    }
    const x = player.transform.x - (l5.alphaAt ? 4 : 2) - i,
      z = player.transform.z + (l5.alphaAt ? 2 : 0);
    if (
      !world.solids.relocate(
        e,
        { x, z, y: world.systems.districts!.groundHeight(x, z) + 0.7, yaw: e.transform.yaw },
        'scene.l5-followers',
        6,
      )
    )
      throw new Error(`Cannot stage L5 follower ${r.key}`);
    host.registerActor(r.key, e, { kind: 'pedestrian' });
  }
}
function stageMetroIngress(world: SimWorld, mission: Mission, player: EntitySnapshot): void {
  // Recorded real-input jam: the standing corgi and all five people at the
  // stairs. The production controller must walk the group through it.
  const poses = [
    [38.25599, -47.54761],
    [37.20675, -48.27262],
    [37.75909, -48.02834],
    [37.21383, -47.56967],
    [38.38523, -48.24918],
  ];
  mission.state.l5!.survivors.forEach((r, i) => {
    const e = world.entities.get(r.id)!;
    Object.assign(e.transform, { x: poses[i][0], z: poses[i][1] });
    delete e.locomotion;
    world.spatial.set(e.id, e.transform.x, e.transform.z);
  });
  player.transform.y = world.systems.districts!.groundHeight(player.transform.x, player.transform.z) + 0.72;
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.physics.playerBody!.setNextKinematicTranslation(player.transform);
  Object.assign(world.previousPlayer!, player.transform);
  const dog = world.entities.get(world.systems.npcs!.companion.spawn())!;
  Object.assign(dog.transform, { x: 37.77191, z: -49.34055, y: 0.975 });
  delete dog.locomotion;
  Object.assign(dog.companion!, { state: 'follow', following: false, velocity: { x: 0, z: 0 }, pickup: null });
  world.spatial.set(dog.id, dog.transform.x, dog.transform.z);
}
function stageAlpha(world: SimWorld, at: NonNullable<NonNullable<LevelSceneSpec['l5Aftermath']>['alphaAt']>, host: LabFixtureHost): void {
  const alpha = world.requireInfected().active.find(e => e.archetype === 'infected.alpha')!;
  const id = alpha.id;
  Object.assign(alpha.transform, { x: at[0], z: at[1], yaw: 0 });
  world.spatial.set(id, at[0], at[1]);
  if (alpha.infected!.territory) Object.assign(alpha.infected!.territory, { x: at[0], z: at[1] });
  host.registerActor('alpha', alpha);
}
export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.l5Aftermath)
    stageAftermath(
      world,
      spec.l5Aftermath,
      world.entities.get(1)!,
      spec.actors?.find(a => a.kind === 'courier'),
      host,
    );
  if (spec.l5Aftermath?.alphaAt) stageAlpha(world, spec.l5Aftermath.alphaAt, host);
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L5 discovery/follower controller, with named prior finds restored before the shot. */
    l5Aftermath?: {
      found: string[];
      /** Hidden survivors already heard (voice marks on the radar). */ heard?: string[];
      /** Initial HP for injured-follower/medicine QA. */ health?: Record<string, number>;
      alphaAt?: Point;
      metroIngress?: boolean;
    };
  }
}
