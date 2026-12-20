/** Run from the repository root with the command in README.md. One JSON receipt per seed. */
import { HeadlessGame } from '../../../tools/headless/session';
import { l10PursuitOf } from '../../../src/levels/L10/services';

const { L10Probe } = await import('../../../tools/qa/acceptance/levels/L10/probe');
const runs: number[] = [];
for (const seed of [1, 2, 3, 4, 5]) {
  const game = new HeadlessGame();
  try {
    let observation = await game.load({ level: 'L10', seed });
    const world = game.world!;
    const probe = new L10Probe();
    probe.installAcceptance(world);
    const steps: Record<string, number> = {};
    let start = 0,
      mounted = 0,
      metres = 0;
    let firstCloseAtPlant: number | undefined;
    world.events.on('objective.completed', event => {
      if (event.type !== 'objective.completed') return;
      steps[event.id] = (steps[event.id] ?? 0) + (world.tick - start) / 60;
      start = world.tick;
    });
    const update = world.update.bind(world);
    world.update = () => {
      const { x, z } = world.entities.get(1)!.transform;
      update();
      const p = world.entities.get(1)!.transform;
      const moved = Math.hypot(p.x - x, p.z - z);
      if (moved < 1) metres += moved; // Exclude the position reset on a retry.
      probe.observe(
        world,
        world.systems.infected!.active.filter(e => e.health.current > 0),
      );
      if (world.systems.mountedGun?.mounted) mounted++;
      if (world.systems.missions!.state.states['cure-installed'] && (l10PursuitOf(world)?.distance() ?? Infinity) < 30)
        firstCloseAtPlant ??= world.tick / 60;
    };
    while (!steps.release && !observation.done && game.ticks < 1800 * 60) observation = game.bot(30, 'complete');
    if (!steps.release) throw Error(`Seed ${seed} did not release the cure`);
    const seconds = start / 60;
    console.log(
      JSON.stringify({
        seed,
        seconds,
        steps,
        ...observation.stats,
        metres,
        firstCloseAtPlant,
        mounted: mounted / 60,
        throwStarted: world.systems.missions!.state.states['l10-overpass-mega'],
        story: probe.story,
        firstMinute: probe.firstMinute,
        pressure: probe.regions,
      }),
    );
    runs.push(seconds);
  } finally {
    game.dispose();
  }
}
const mean = runs.reduce((a, b) => a + b) / runs.length;
console.log(JSON.stringify({ mean }));
if (mean > 480) process.exitCode = 1;
