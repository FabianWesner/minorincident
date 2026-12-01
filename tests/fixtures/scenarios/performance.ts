import { registerScenarioSetup } from '../../../src/sim/world/scenarioSetups';
import type { ScenarioDefinition } from '../../../src/sim/district/loader';
import type { SimWorld } from '../../../src/sim/world/SimWorld';
import { InfectedSystem } from '../../../src/sim/ai/infected/InfectedSystem';
import { Combat } from '../../../src/sim/combat/Combat';
import { SimPhase } from '../../../src/core/EventBus';
import type { QualityTier } from '../../../src/core/Quality';
import { l8Of } from '../../../src/levels/L8/access';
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
export const performanceLevels: Record<string, { level: string; spot: string }> = {
  'perf-l1-foliage-200': { level: 'L1', spot: 'V5' },
  // Retain the public probe ID; L6 is now the authored subway shelter.
  'perf-l6-mainstreet': { level: 'L6', spot: 'D-SUBWAY/W0/l6-shelter-calm' },
  /** E23: the devastated Fairhaven (W5) at the pair-plaza camera with the worst-cap crowd (the retired L5 convoy bridge was the old stress scene). */
  'perf-l5-aftermath': { level: 'L5', spot: 'D-FAIR/W5/pair-plaza' },
  'perf-l8-mixed-outbreak': { level: 'L8', spot: '' },
  /** E25 night budget: L1's town at night, 41 street lamps (plus windows/signs) in the high light-field window, 60 runners. */
  'perf-night-street': { level: 'night-street', spot: '' },
};
/** Street-lamp-densest point of D-GROVE for the 80 m high-tier light-field window. */
export const nightStreetFocus = { x: -12, z: 4 };
/** Identical seeded, active runner load for browser counters and the Node runner. */
export function populateHorde(world: SimWorld, count: number): void {
  world.combat!.damage.god = true;
  const p = world.entities.get(1)!.transform;
  for (let i = 0; i < count; i++)
    world.infected!.spawn('infected.runner', { x: p.x + (i % 20) * 0.8 - 8, z: p.z + Math.floor(i / 20) * 0.8 - 12 }, { state: 'chase' });
}
/** The perf level includes real campaign geometry/colliders and a worst-cap crowd at its photo spot.
 * Only the debug scenario installs this load; campaign ownership remains with its level epic. */
export function installPerformanceLevel(world: SimWorld, tier: QualityTier, name: string): void {
  if (name === 'perf-l8-mixed-outbreak') {
    installZooOutbreak(world, tier);
    return;
  }
  if (name === 'perf-night-street') {
    installNightStreet(world);
    return;
  }
  const district = world.districts!.districts.find(
    d =>
      d.id ===
      (name === 'perf-l6-mainstreet'
        ? 'D-SUBWAY'
        : name === 'perf-l1-foliage-200'
          ? 'D-MAIN'
          : name === 'perf-l5-aftermath'
            ? 'D-FAIR'
            : 'D-EDGE'),
  )!;
  const shelter = name === 'perf-l6-mainstreet' ? district.layout.anchors['player-start'].position : null;
  const origin = shelter ? [district.origin[0] + shelter[0], district.origin[1] + shelter[2]] : district.origin;
  const { min, max } = world.districts!.nav;
  const walls: NonNullable<ScenarioDefinition['walls']> = [];
  for (const d of world.districts!.districts)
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
  if (name !== 'perf-l1-foliage-200') world.missions?.begin();
  const alreadyUpdating = world.infected !== null;
  if (!world.infected || name === 'perf-l1-foliage-200')
    world.infected = new InfectedSystem(world, {
      ...arena,
      name,
      ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
      walls,
    });
  world.infected.population.levelCap = 200;
  world.infected.director.tier = name === 'perf-l1-foliage-200' ? 'high' : tier;
  if (!alreadyUpdating) world.events.on('sim.tick', () => world.infected!.update(), SimPhase.ai);
  world.combat!.damage.god = true;
  const target = name === 'perf-l1-foliage-200' || tier === 'high' ? 200 : 100;
  const player = world.entities.get(1)!;
  if (!world.infected.nav.clear(origin[0], origin[1], 0.4)) throw new Error('Perf photo spot is blocked');
  // L5 begin places the courier in the cellar. Preserve that authored final
  // pose; the paired photo camera and stress crowd remain at the plaza.
  if (name !== 'perf-l5-aftermath') Object.assign(player.transform, { x: origin[0], z: origin[1] });
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, player.transform.x, player.transform.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  if (name === 'perf-l1-foliage-200') {
    world.missions?.begin();
    world.scenario = name;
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
      if (world.infected.population.living < target && world.infected.nav.clear(point.x, point.z, 0.4))
        world.infected.spawn('infected.runner', point, { state: 'chase' });
    if (world.infected.population.living !== target) throw new Error('Foliage combat stress scene lacks crowd positions');
    return;
  }
  // Authored colliders constrain placement; a grid scan yields reproducible legal positions.
  for (let z = -24; z < 24 && world.infected.population.living < target; z += 1.2)
    for (let x = -24; x < 24 && world.infected.population.living < target; x += 1.2) {
      const p = { x: x + origin[0], z: z + origin[1] };
      if (world.infected.nav.clear(p.x, p.z, 0.4)) world.infected.spawn('infected.runner', p, { state: 'chase' });
    }
  if (world.infected.population.living !== target) throw new Error('Perf district lacks legal crowd positions');
}

/** 60 idle runners around the survivor at the lamp-dense focus; god mode keeps the measurement stable. */
function installNightStreet(world: SimWorld): void {
  const { min, max } = world.districts!.nav;
  world.combat ??= new Combat(world, { ...arena, name: 'perf-night-street', player: { ...world.entities.get(1)!.transform } });
  const alreadyUpdating = world.infected !== null;
  world.infected = new InfectedSystem(world, {
    ...arena,
    name: 'perf-night-street',
    ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
  });
  if (!alreadyUpdating) world.events.on('sim.tick', () => world.infected!.update(), SimPhase.ai);
  world.combat!.damage.god = true;
  const player = world.entities.get(1)!,
    nav = world.infected.nav;
  let at = nightStreetFocus;
  for (let r = 0; r < 12 && !nav.clear(at.x, at.z, 0.4); r++) at = { x: nightStreetFocus.x + r * 0.7, z: nightStreetFocus.z };
  Object.assign(player.transform, { x: at.x, z: at.z });
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  for (let z = -10; z < 12 && world.infected.population.living < 60; z += 1.3)
    for (let x = -12; x < 12 && world.infected.population.living < 60; x += 1.3) {
      const p = { x: at.x + x, z: at.z + z };
      if (Math.hypot(x, z) > 3 && nav.clear(p.x, p.z, 0.4)) world.infected.spawn('infected.runner', p, { state: 'idle' });
    }
  if (world.infected.population.living !== 60) throw new Error('Night street lacks crowd positions');
}

/** E30 worst-cap zoo load: same-id healthy animal conversion, four Alphas, regular humans and the intact safe crowd. */
function installZooOutbreak(world: SimWorld, tier: QualityTier): void {
  const m = world.missions!,
    zoo = l8Of(m)!;
  m.begin();
  world.npcs!.setQuality(tier);
  world.combat!.damage.god = true;
  world.missions!.setState('breached', true);
  zoo.state.breachedAt = Math.max(1, world.tick);
  zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
  const ai = world.infected!,
    at = { x: -60, z: -12 },
    player = world.entities.get(1)!;
  Object.assign(player.transform, at);
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  // The stress fixture moves the whole party to its photo spot, as a checkpoint restore does.
  world.npcs!.companion.respawnNear();
  for (const id of zoo.state.animals) world.npcs!.civilians.outbreak!.turnNow(world.entities.get(id)!);
  const species = ['infected.lion', 'infected.gorilla', 'infected.elephant', 'infected.zebra', 'infected.flamingo'];
  const points = [];
  for (let z = -48; z < 15; z += 1.4) for (let x = -80; x < -35; x += 1.4) points.push({ x, z });
  points.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
  let placed = 0;
  for (const { x, z } of points) {
    if (ai.population.living >= ai.population.cap) break;
    const archetype = placed < 4 ? 'infected.alpha' : placed < 9 ? species[placed - 4] : 'infected.runner';
    if (!ai.nav.clear(x, z, archetype === 'infected.elephant' ? 1.3 : 0.9)) continue;
    ai.spawn(archetype, { x, z }, { state: 'idle' });
    placed++;
  }
  if (ai.population.living !== ai.population.cap) throw new Error('Zoo stress fixture lacks mixed crowd positions');
}
registerScenarioSetup(['perf-horde-200', 'perf-horde-100'], world => {
  world.infected!.director.tier = world.scenario === 'perf-horde-100' ? 'low' : 'high';
  populateHorde(world, world.scenario === 'perf-horde-100' ? 100 : 200);
});
