/** Owns the level's performance scene metadata and stress-fixture setup. */
import { dHypot } from '../../core/deterministicMath';
import type { PerformanceFixture } from '../../sim/level/performanceFixture';
import type { SimWorld } from '../../sim/root/SimWorld';
import { l8Of } from './access';
function installZooOutbreak(world: SimWorld): void {
  const m = world.systems.missions!,
    zoo = l8Of(m)!;
  m.begin();
  world.debug.god = true;
  world.systems.missions!.setState('breached', true);
  zoo.state.breachedAt = Math.max(1, world.tick);
  zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
  const ai = world.systems.infected!,
    at = { x: -60, z: -12 },
    player = world.entities.get(1)!;
  Object.assign(player.transform, at);
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  world.physics.playerBody!.setTranslation(player.transform, true);
  // The stress fixture moves the whole party to its photo spot, as a checkpoint restore does.
  world.systems.npcs!.companion.respawnNear();
  for (const id of zoo.state.animals) world.systems.npcs!.civilians.outbreak!.turnNow(world.entities.get(id)!);
  const species = ['infected.lion', 'infected.gorilla', 'infected.elephant', 'infected.zebra', 'infected.flamingo'];
  const points = [];
  for (let z = -48; z < 15; z += 1.4) for (let x = -80; x < -35; x += 1.4) points.push({ x, z });
  points.sort((a, b) => dHypot(a.x - at.x, a.z - at.z) - dHypot(b.x - at.x, b.z - at.z));
  let placed = 0;
  for (const { x, z } of points) {
    if (ai.population.room('ceiling') <= 0) break;
    const archetype = placed < 4 ? 'infected.alpha' : placed < 9 ? species[placed - 4] : 'infected.runner';
    if (!ai.nav.clear(x, z, archetype === 'infected.elephant' ? 1.3 : 0.9)) continue;
    ai.spawn(archetype, { x, z }, { state: 'idle' });
    placed++;
  }
  if (ai.population.room('ceiling') !== 0) throw new Error('Zoo stress fixture lacks mixed crowd positions');
}
export const performanceScenes: readonly PerformanceFixture[] = [
  { id: 'perf-l8-mixed-outbreak', level: 'L8', spot: '', install: installZooOutbreak },
];
