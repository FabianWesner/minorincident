/** Allied fire geometry and recovery clocks operate on authored actor data without querying a level. */
import { expect, test, vi } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { allyState } from '../../src/sim/npc/types';
import { updateAlly } from '../../src/sim/outbreak/Allies';
import { testInternals } from '../../src/sim/outbreak/Outbreak';
import { l8Of } from '../../src/levels/L8/access';
import { l8Route } from '../../src/levels/L8/data/bosses';
import { l9Of } from '../../src/levels/L9/access';
import { l9Course } from '../../src/levels/L9/data';

for (const excluded of [true, false])
  test(`an ordinary fighter ${excluded ? 'excludes' : 'acquires'} a target using its authored fire area`, async () => {
    const world = await loadLevel('L1', 1);
    try {
      for (const actor of world.systems.infected!.active) actor.health.current = 0;
      const civilians = world.systems.npcs!.civilians,
        outbreak = civilians.outbreak!,
        e = world.entities.get(outbreak.spawnPedestrian({ x: 5, z: 0 }))!,
        c = e.civilian!,
        target = world.systems.infected!.spawn('infected.runner', { x: 8, z: 0 });
      c.ally = allyState('soldier', null, true);
      c.ally.engaged = true;
      c.ally.nextAttack = world.tick + 1000;
      if (excluded) civilians.fireExclusions.set(e.id, [{ x0: 7, x1: 9, z0: -1, z1: 1 }]);
      vi.spyOn(world.systems.combat!.query, 'shotVisible').mockReturnValue(true);
      updateAlly(world, e, () => true);
      expect(c.ally.targetId).toBe(excluded ? 0 : target);
      expect(c.ally.arenaWait).toBeUndefined();
    } finally {
      vi.restoreAllMocks();
      world.dispose();
    }
  });

test('covered retreat respects both authored bounds and its arrival distance', async () => {
  const world = await loadLevel('L1', 1);
  try {
    for (const actor of world.systems.infected!.active) actor.health.current = 0;
    const civilians = world.systems.npcs!.civilians,
      e = world.entities.get(civilians.outbreak!.spawnPedestrian({ x: 5, z: 0 }))!,
      c = e.civilian!,
      player = world.entities.get(1)!;
    c.ally = allyState('soldier');
    c.ally.run = { x: 20, z: 0 };
    c.ally.follow = { targetId: 1, slot: 0, minM: 2, maxM: 6, engageM: 10, leashM: 15, moveMs: 3 };
    civilians.coveredRuns = [{ leaderAfterX: 10, actorBeforeX: 10, stopM: 0.5 }];
    const move = vi.spyOn(world.followers, 'move').mockReturnValue(true),
      retreat = () => move.mock.calls.filter(([, goal, , , stop]) => goal === c.ally!.run && stop === 0.5);
    player.transform.x = 10;
    updateAlly(world, e, () => true);
    expect(retreat()).toHaveLength(0);
    player.transform.x = 10.01;
    updateAlly(world, e, () => true);
    expect(retreat()).toHaveLength(1);
    e.transform.x = 10;
    updateAlly(world, e, () => true);
    expect(retreat()).toHaveLength(1);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});

test('evacuation recovery waits for the door clock and the full hold, then removes evacuated actors', async () => {
  const world = await loadLevel('L9', 1);
  try {
    const state = l9Of(world.systems.missions)!.driving.state,
      outbreak = world.systems.npcs!.civilians.outbreak!,
      e = world.entities.get(state.roster[0])!,
      c = e.civilian!,
      id = world.systems.infected!.spawn('infected.runner', e.transform),
      attacker = world.entities.get(id)!;
    c.ally = undefined;
    c.state = 'grabbed';
    c.attacker = id;
    c.entered = world.tick;
    state.evacuationAt = world.tick - l9Course.evacuation.doorWaitTicks;
    world.systems.infected!.events.emit({ type: 'brains.ready', tick: world.tick });
    vi.spyOn(world.systems.infected!, 'holding').mockReturnValue(id);
    const hits = attacker.infected!.grabHits;
    world.tick += 179;
    testInternals(outbreak).held(e);
    expect(c.state).toBe('grabbed');
    world.tick++;
    testInternals(outbreak).held(e);
    expect(c.state).not.toBe('grabbed');
    expect(attacker.infected!.grabHits).toBe(hits + 1);
    state.evacuated.push(e.id);
    world.systems.infected!.events.emit({ type: 'brains.ready', tick: world.tick });
    expect(outbreak.selfRescueWindows.has(e.id)).toBe(false);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});

test('an arena publishes only its waiting fighters and removes the fire exclusion when it clears', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const zoo = l8Of(world.systems.missions)!,
      arena = zoo.state.arenas[0],
      civilians = world.systems.npcs!.civilians,
      actor = world.entities.get(civilians.outbreak!.spawnPedestrian(world.entities.get(1)!.transform))!;
    actor.civilian!.ally = allyState('soldier');
    actor.civilian!.ally.arenaWait = true;
    arena.phase = 1;
    world.systems.infected!.events.emit({ type: 'brains.ready', tick: world.tick });
    expect(civilians.fireExclusions.get(actor.id)).toEqual([l8Route.find(row => row.id === arena.id)!.zone]);
    arena.phase = 3;
    world.systems.infected!.events.emit({ type: 'brains.ready', tick: world.tick });
    expect(civilians.fireExclusions.size).toBe(0);
  } finally {
    world.dispose();
  }
});
