/** Owns the level's performance scene metadata and stress-fixture setup. */
import { dHypot } from '../../core/deterministicMath';
import type { PerformanceFixture } from '../../sim/level/performanceFixture';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { ScenarioDefinition } from '../../sim/district/loader';
import { InfectedSystem } from '../../sim/ai/infected/InfectedSystem';
import { Combat } from '../../sim/combat/Combat';
import { SimPhase } from '../../core/EventBus';
function installNightStreet(world: SimWorld, arena: ScenarioDefinition, nightStreetFocus: { x: number; z: number }): void {
  const { min, max } = world.systems.districts!.nav;
  world.systems.combat ??= new Combat(world, { ...arena, name: 'perf-night-street', player: { ...world.entities.get(1)!.transform } });
  const alreadyUpdating = world.systems.infected !== null;
  world.systems.infected = new InfectedSystem(world, {
    ...arena,
    name: 'perf-night-street',
    ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
  });
  if (!alreadyUpdating) world.events.on('sim.tick', () => world.systems.infected!.update(), SimPhase.ai);
  world.debug.god = true;
  const player = world.entities.get(1)!,
    nav = world.systems.infected.nav;
  let at = nightStreetFocus;
  for (let r = 0; r < 12 && !nav.clear(at.x, at.z, 0.4); r++) at = { x: nightStreetFocus.x + r * 0.7, z: nightStreetFocus.z };
  Object.assign(player.transform, { x: at.x, z: at.z });
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  for (let z = -10; z < 12 && world.systems.infected.population.room('ceiling', { cap: 60 }) > 0; z += 1.3)
    for (let x = -12; x < 12 && world.systems.infected.population.room('ceiling', { cap: 60 }) > 0; x += 1.3) {
      const p = { x: at.x + x, z: at.z + z };
      if (dHypot(x, z) > 3 && nav.clear(p.x, p.z, 0.4)) world.systems.infected.spawn('infected.runner', p, { state: 'idle' });
    }
  if (world.systems.infected.population.room('ceiling', { cap: 60 }) !== 0) throw new Error('Night street lacks crowd positions');
}

export const performanceScenes: readonly PerformanceFixture[] = [
  { id: 'perf-l1-foliage-200', level: 'L1', spot: 'V5', district: 'D-MAIN', stress: true },
  { id: 'perf-night-street', level: 'night-street', spot: '', install: installNightStreet },
];
export const defaultPerformance: PerformanceFixture = { id: '', level: '', spot: '', district: 'D-EDGE' };
