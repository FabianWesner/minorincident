/** Shared actor and restore fixes apply independently of the level that originally exposed them. */
import { expect, test, vi } from 'vitest';
import { SimPhase } from '../../src/core/SimPhase';
import { loadLevel } from '../../tools/sim-runner/load';
import { allyState } from '../../src/sim/npc/types';
import { updateAlly } from '../../src/sim/outbreak/Allies';
import type { SimWorld } from '../../src/sim/root/SimWorld';

function pedestrian(world: SimWorld) {
  const outbreak = world.systems.npcs!.civilians.outbreak!,
    player = world.entities.get(1)!.transform;
  return world.entities.get(outbreak.spawnPedestrian({ x: player.x + 2, z: player.z }))!;
}

test('a following survivor issues no kerb-yield movement while knocked down and resumes when up', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const e = pedestrian(world),
      c = e.civilian!,
      outbreak = world.systems.npcs!.civilians.outbreak!;
    c.survivor = { key: 'mia', mode: 'follow', leader: 1, slot: 0, cover: false, waitAt: 0, foundAt: 0 };
    c.vehicleYield = { target: { x: e.transform.x + 5, z: e.transform.z }, until: world.tick + 120 };
    c.knockedUntil = world.tick + 60;
    const move = vi.spyOn(world.followers, 'move').mockReturnValue(true);
    outbreak.update();
    expect(move.mock.calls.filter(([actor]) => actor.id === e.id)).toHaveLength(0);
    c.knockedUntil = world.tick;
    outbreak.update();
    expect(move.mock.calls.filter(([actor]) => actor.id === e.id)).toHaveLength(1);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});

test('cleanup clears a sheltered cower in the same tick that combat removes the last threat', async () => {
  const world = await loadLevel('L1', 1);
  try {
    for (const actor of world.systems.infected!.active) actor.health.current = 0;
    const e = pedestrian(world),
      c = e.civilian!,
      outbreak = world.systems.npcs!.civilians.outbreak!,
      id = world.systems.infected!.spawn('infected.runner', { x: e.transform.x + 8, z: e.transform.z });
    c.schedule = [{ activity: 'look', anchor: 'refuge/shelter', target: { x: e.transform.x, z: e.transform.z }, ticks: 600 }];
    c.scheduleStep = 0;
    c.story = { clip: 'npc-cower', start: world.tick };
    expect(outbreak.threatNear(e)).toBe(true);
    world.events.on(
      'sim.tick',
      () => {
        world.entities.get(id)!.health.current = 0;
      },
      SimPhase.combat,
    );
    world.update();
    expect(outbreak.threatNear(e)).toBe(false);
    expect(c.story?.clip).not.toBe('npc-cower');
  } finally {
    world.dispose();
  }
});

test('a streamed pushable with an older placement ID keeps its identity and saved pose outside the crossing', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const props = world.systems.props!,
      item = props.items.find(row => world.entities.get(row.entityId)!.health.current > 0)!,
      entity = world.entities.get(item.entityId)!,
      saved = { ...props.chunkState(item.entityId)!, id: 'retired-route/saved-prop' };
    props.unloadChunk(entity.id);
    props.loadChunk(entity.id, saved);
    const restored = props.items.find(row => row.entityId === entity.id)!;
    expect(world.entities.get(entity.id)).toBe(entity);
    expect(restored.id).toBe(saved.id);
    expect(restored.pose.p).toEqual(saved.p);
    expect(restored.fixed).toBe(saved.fixed);
    expect(restored.braced).toBe(saved.braced);
  } finally {
    world.dispose();
  }
});

test('a run order keeps moving a following ally when no authored formation supplies a plan', async () => {
  const world = await loadLevel('L5', 1);
  try {
    for (const actor of world.systems.infected!.active) actor.health.current = 0;
    const e = pedestrian(world),
      c = e.civilian!;
    c.survivor = { key: 'mia', mode: 'follow', leader: 1, slot: 0, cover: false, waitAt: 0, foundAt: 0 };
    c.ally = allyState('officer');
    c.ally.run = { x: e.transform.x + 8, z: e.transform.z };
    expect(world.followers.plan(e)).toBeUndefined();
    const move = vi.spyOn(world.followers, 'move').mockReturnValue(true);
    updateAlly(world, e, () => true);
    expect(move.mock.calls.some(([actor, goal]) => actor === e && goal === c.ally!.run)).toBe(true);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});
