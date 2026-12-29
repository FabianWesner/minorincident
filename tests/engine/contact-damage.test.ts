/** Authored contact rosters absorb a surviving bite as HP damage and leave lethal or unrostered bites to infection. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { l7EncountersOf } from '../../src/levels/L7/services';
import { infectedHumanBite } from '../../src/data/infected';
import { endBite } from '../../src/sim/ai/infected/bites';

test('an evacuee survives a contact wound; removing it from the roster restores ordinary bite conversion', async () => {
  const world = await loadLevel('L7', 1);
  try {
    const ai = world.systems.infected!;
    for (const actor of [...ai.active]) ai.release(actor);
    const row = l7EncountersOf(world)!.state.roster[0];
    const target = world.entities.get(row.id)!;
    target.health.current = 100;
    const id = ai.spawn('infected.runner', target.transform);
    const source = world.entities.get(id)!;
    Object.assign(source.transform, target.transform);
    const state = source.infected!,
      brain = state.human!;
    const conversions: number[] = [];
    world.events.on('outbreak.bite', event => {
      if (event.type === 'outbreak.bite' && event.targetId === target.id && event.turns) conversions.push(event.targetId);
    });
    ai.events.emit({ type: 'brains.ready', tick: world.tick });
    brain.biteTargetId = target.id;
    endBite(ai, source, state, brain, true);
    expect(target.health.current).toBe(100 - infectedHumanBite.damage);
    expect(source.combat!.staggerUntil).toBeGreaterThanOrEqual(world.tick + infectedHumanBite.shoveTicks);
    expect(target.infection).toBeUndefined();
    expect(conversions).toEqual([]);

    row.status = 'dead';
    ai.events.emit({ type: 'brains.ready', tick: world.tick });
    brain.biteTargetId = target.id;
    endBite(ai, source, state, brain, true);
    expect(conversions).toEqual([target.id]);
  } finally {
    world.dispose();
  }
});
