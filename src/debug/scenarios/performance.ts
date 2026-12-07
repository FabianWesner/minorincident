import { registerScenarioSetup } from '../../sim/world/scenarioSetups';
import type { ScenarioDefinition } from '../../sim/district/loader';
import type { SimWorld } from '../../sim/root/SimWorld';
import { InfectedSystem } from '../../sim/ai/infected/InfectedSystem';
import { SimPhase } from '../../core/EventBus';
import type { QualityTier } from '../../core/Quality';
import { levelTool, levelToolValues } from '../../sim/level/levelTools';
import { sandboxMissionId } from '../../sim/missions/types';
const arena: ScenarioDefinition = {
  name: 'perf-horde-200',
  survivor: true,
  combat: true,
  infected: true,
  ground: { width: 120, depth: 120 },
  player: { x: 0, y: 0.705, z: 0 },
};
export const performanceScenarios: Record<string, ScenarioDefinition> = {
  'perf-horde-200': arena,
  'perf-horde-100': { ...arena, name: 'perf-horde-100' },
};
export const performanceLevels = () =>
  Object.fromEntries(levelToolValues('performance-scenes').flatMap(scenes => scenes.map(scene => [scene.id, scene])));
/** Street-lamp-densest point of D-GROVE for the 80 m high-tier light-field window. */
export const nightStreetFocus = { x: -12, z: 4 };
/** Identical seeded, active runner load for browser counters and the Node runner. */
export function populateHorde(world: SimWorld, count: number): void {
  world.debug.god = true;
  const p = world.entities.get(1)!.transform;
  for (let i = 0; i < count; i++)
    world.systems.infected!.spawn(
      'infected.runner',
      { x: p.x + (i % 20) * 0.8 - 8, z: p.z + Math.floor(i / 20) * 0.8 - 12 },
      { state: 'chase' },
    );
}
/** The perf level includes real campaign geometry/colliders and a worst-cap crowd at its photo spot.
 * Only the debug scenario installs this load; campaign ownership remains with its level epic. */
export function installPerformanceLevel(world: SimWorld, tier: QualityTier, name: string): void {
  const scene = performanceLevels()[name] ?? levelTool('performance-default');
  if (scene.install) {
    scene.install(world, arena, nightStreetFocus);
    return;
  }
  const district = world.systems.districts!.districts.find(d => d.id === scene.district)!;
  const shelter = scene.anchor ? district.layout.anchors[scene.anchor].position : null;
  const origin = shelter ? [district.origin[0] + shelter[0], district.origin[1] + shelter[2]] : district.origin;
  const { min, max } = world.systems.districts!.nav;
  const walls: NonNullable<ScenarioDefinition['walls']> = [];
  for (const d of world.systems.districts!.districts)
    for (const box of d.decay.colliders
      .filter(c => !c.walkable)
      .map(c => c.aabb)
      .concat(d.blockers))
      walls.push({
        x: (box.min[0] + box.max[0]) / 2 + d.origin[0],
        y: (box.min[1] + box.max[1]) / 2,
        z: (box.min[2] + box.max[2]) / 2 + d.origin[1],
        halfX: (box.max[0] - box.min[0]) / 2,
        halfY: (box.max[1] - box.min[1]) / 2,
        halfZ: (box.max[2] - box.min[2]) / 2,
      });
  // Prepare the campaign cast before installing the E18 stress cap. Replacing an
  // already-populated AI leaves its actors orphaned in the render entity store;
  // preparing afterwards also replaces the stress cap with L5's campaign cap.
  if (!scene.stress) world.systems.missions?.begin();
  const alreadyUpdating = world.systems.infected !== null;
  if (!world.systems.infected || scene.stress)
    world.systems.infected = new InfectedSystem(world, {
      ...arena,
      name,
      ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
      walls,
    });
  world.systems.infected.population.levelCap = 200;
  if (!alreadyUpdating) world.events.on('sim.tick', () => world.systems.infected!.update(), SimPhase.ai);
  world.debug.god = true;
  const target = scene.stress || tier === 'high' ? 200 : 100;
  const player = world.entities.get(1)!;
  if (!world.systems.infected.nav.clear(origin[0], origin[1], 0.4)) throw new Error('Perf photo spot is blocked');
  // L5 begin places the courier in the cellar. Preserve that authored final
  // pose; the paired photo camera and stress crowd remain at the plaza.
  if (!scene.preservePose) Object.assign(player.transform, { x: origin[0], z: origin[1] });
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, player.transform.x, player.transform.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  if (scene.stress) {
    world.systems.missions?.begin();
    world.setSandboxScenario(sandboxMissionId(name));
    // Hold the stress load at V5: overlapping crowd capsules must not push the
    // survivor and the entire attacking crowd out of the measurement frustum.
    world.events.on(
      'sim.tick',
      () => {
        Object.assign(player.transform, { x: origin[0], y: 0.705, z: origin[1] });
        world.physics.playerBody!.setTranslation(player.transform, true);
        world.physics.playerBody!.setLinvel({ x: 0, y: 0, z: 0 }, true);
        world.spatial.set(1, player.transform.x, player.transform.z);
      },
      SimPhase.input,
    );
    // Deliberately stress both render tiers with 200 nearby actors, beyond the campaign's low-tier cap.
    const points = [];
    for (let z = -3; z <= 3; z += 0.45)
      for (let x = -7; x <= 7; x += 0.45) points.push({ x: x + player.transform.x, z: z + player.transform.z });
    points.sort(
      (a, b) =>
        Math.hypot(a.x - player.transform.x, a.z - player.transform.z) - Math.hypot(b.x - player.transform.x, b.z - player.transform.z),
    );
    for (const point of points)
      if (world.systems.infected.population.living < target && world.systems.infected.nav.clear(point.x, point.z, 0.4))
        world.systems.infected.spawn('infected.runner', point, { state: 'chase' });
    if (world.systems.infected.population.living !== target) throw new Error('Foliage combat stress scene lacks crowd positions');
    return;
  }
  // Authored colliders constrain placement; a grid scan yields reproducible legal positions.
  for (let z = -24; z < 24 && world.systems.infected.population.living < target; z += 1.2)
    for (let x = -24; x < 24 && world.systems.infected.population.living < target; x += 1.2) {
      const p = { x: x + origin[0], z: z + origin[1] };
      if (world.systems.infected.nav.clear(p.x, p.z, 0.4)) world.systems.infected.spawn('infected.runner', p, { state: 'chase' });
    }
  if (world.systems.infected.population.living !== target) throw new Error('Perf district lacks legal crowd positions');
}

/** 60 idle runners around the survivor at the lamp-dense focus; god mode keeps the measurement stable. */
/** E30 worst-cap zoo load: same-id healthy animal conversion, four Alphas, regular humans and the intact safe crowd. */
registerScenarioSetup(['perf-horde-200', 'perf-horde-100'], world => {
  populateHorde(world, world.scenario === 'perf-horde-100' ? 100 : 200);
});
