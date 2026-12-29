/** Zoo transformations are level-owned commands on the normal infection event, after its ordinary observers. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { l8Of } from '../../src/levels/L8/access';

test('an active flamingo fight completes infection after stagger observers, keeping the same actor', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const zoo = l8Of(world.systems.missions)!;
    const birdId = zoo.state.animals.find(id => world.entities.get(id)?.civilian?.enclosureAnimal === 'flamingo')!;
    const bird = world.entities.get(birdId)!;
    const arena = zoo.bosses.state.find(row => row.id === 'flamingo')!;
    arena.phase = 1;
    const seen: { phase: string; infected: boolean }[] = [];
    world.events.on(
      'outbreak.infection',
      event => {
        if (event.type === 'outbreak.infection' && event.entityId === birdId)
          seen.push({ phase: event.phase, infected: !!world.entities.get(birdId)?.infected });
      },
      5,
    );
    const outbreak = world.systems.npcs!.civilians.outbreak!;
    outbreak.infect(bird, 1);
    expect(seen).toEqual([
      { phase: 'stagger', infected: false },
      { phase: 'infected', infected: true },
    ]);
    expect(world.entities.get(birdId)).toBe(bird);
    expect(bird.infected).toBeDefined();
  } finally {
    world.dispose();
  }
});
