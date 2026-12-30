/** Run with an optional path to the original source tree to time both simulations in alternating order. */
import '../../src/debug/scenarios';
import { resolve } from 'node:path';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { emptyInput } from '../../src/core/InputFrame';

async function arena(World: typeof SimWorld, seed: number, count: number) {
  const world = new World();
  await world.init();
  world.loadScenario('horde-arena', seed);
  const ai = world.systems.infected!;
  ai.configureHumanBrain();
  if (count !== 100) world.systems.combat!.setLoadout(['weapon.bat'], ['weapon.kick']);
  world.systems.combat!.damage.god = count === 100;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + seed,
      r = 5 + (i % 10);
    const id = ai.spawn('infected.runner', { x: r * Math.cos(angle), z: r * Math.sin(angle) }, { state: 'chase' });
    Object.assign(world.entities.get(id)!.infected!.human!, { mode: 'chase', targetId: 1, pauseUntil: 0, looking: false });
  }
  return world;
}

async function fight(World: typeof SimWorld, seed: number) {
  const world = await arena(World, seed, 3);
  try {
    let damage = 0;
    world.events.on('player.damaged', event => {
      if (event.type === 'player.damaged') damage += event.amount;
    });
    const p = world.entities.get(1)!;
    const d = (e: typeof p) => Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z);
    for (let tick = 0; tick <= 1800; tick++) {
      const t = world.systems.infected!.active.filter(e => e.health.current > 0).sort((a, b) => d(a) - d(b))[0];
      if (!t || p.health.current <= 0 || tick === 1800)
        return { seed, damage, tick, result: !t ? 'clear' : p.health.current <= 0 ? 'dead' : 'timeout' };
      const n = d(t) || 1;
      world.applyInput(
        {
          ...emptyInput(),
          left: { down: tick % 3 === 0, held: true, up: false },
          aimSource: 'pointer',
          aim: { x: (t.transform.x - p.transform.x) / n, z: (t.transform.z - p.transform.z) / n },
        },
        'mouse-keyboard',
      );
      world.update();
    }
  } finally {
    world.dispose();
  }
}

const builds = [{ name: 'current', World: SimWorld }];
if (process.argv[2]) {
  const src = resolve(process.argv[2], 'src');
  await import(src + '/debug/scenarios/index.ts');
  builds.unshift({ name: 'base', World: (await import(src + '/sim/root/SimWorld.ts')).SimWorld });
}
for (const { name, World } of builds) for (let seed = 1; seed <= 12; seed++) console.log(name, await fight(World, seed));

const runs = [];
for (const { name, World } of builds) runs.push({ name, world: await arena(World, 1, 100), samples: [] as number[] });
try {
  for (let tick = 0; tick < 2400; tick++) {
    runs.reverse();
    for (const { world, samples } of runs) {
      const start = performance.now();
      world.update();
      if (tick >= 600) samples.push(performance.now() - start);
    }
  }
  for (const { name, world, samples } of runs) {
    samples.sort((a, b) => a - b);
    console.log(name, {
      bodies: world.systems.infected!.active.length,
      median: samples[900],
      mean: samples.reduce((a, b) => a + b) / samples.length,
    });
  }
} finally {
  for (const { world } of runs) world.dispose();
}
