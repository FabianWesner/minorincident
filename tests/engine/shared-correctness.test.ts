/** Shared actor and restore fixes apply independently of the level that originally exposed them. */
import { expect, test, vi } from 'vitest';
import { SimPhase } from '../../src/core/SimPhase';
import { loadLevel } from '../../tools/sim-runner/load';
import { allyState } from '../../src/sim/npc/types';
import { updateAlly } from '../../src/sim/outbreak/Allies';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { followerGoal } from '../../src/sim/followers/goal';
import { actorRadius } from '../../src/sim/world/actorContact';
import { followerTracking } from '../../src/core/MotionResponse';

function pedestrian(world: SimWorld) {
  const outbreak = world.systems.npcs!.civilians.outbreak!,
    player = world.entities.get(1)!.transform;
  return world.entities.get(outbreak.spawnPedestrian({ x: player.x + 2, z: player.z }))!;
}

test('a crowded corpse detour advances past a near corner only when the full next leg is clear', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const e = pedestrian(world),
      { x, z } = e.transform,
      corner = { x: x - 0.4, z },
      next = { x, z: z + 1 },
      goal = { x, z: z + 8 };
    const route = [corner, next, goal];
    e.civilian!.survivor = { key: 'mia', mode: 'follow', leader: 1, slot: 0, cover: false, waitAt: 0, foundAt: 0, corpseRoute: route };
    const choose = () => followerGoal(world, e, goal, 4, 0.5, world.systems.infected!.nav);
    const clear = vi.spyOn(world.solids, 'clear').mockReturnValue(false);
    const sweep = vi.spyOn(world.solids, 'sweep').mockReturnValueOnce(0.8).mockReturnValueOnce(1);
    // Walk the planned arc while approaching the corner, even in a moving queue.
    e.motion = { velocity: { x: -4, z: 0 }, speed: 4, moving: true, distance: 1 };
    expect(choose()).toMatchObject(corner);
    e.motion = { velocity: { x: 0, z: 0 }, speed: 0, moving: false, distance: 1 };
    clear.mockReturnValueOnce(true);
    expect(choose()).toMatchObject(corner);
    expect(clear).toHaveBeenCalledWith({ ...corner, y: e.transform.y }, actorRadius(e), e.id);
    expect(sweep).not.toHaveBeenCalled();
    // Separation now keeps the follower 40 cm from an occupied corner.
    expect(choose()).toMatchObject(corner);
    expect(sweep).toHaveBeenCalledWith(e, { x: 0, z: 1 }, 1, actorRadius(e));
    expect(choose()).toMatchObject(next);
    expect(route).toEqual([next, goal]);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});

test('a zero-damage blast drops a standing civilian but neither extends nor shortens a knockdown', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const e = pedestrian(world),
      c = e.civilian!,
      blast = () => world.systems.npcs!.civilians.hit(e, 'explosive');
    blast();
    expect(c.knockedUntil).toBe(world.tick + 90);
    world.tick += 60;
    blast();
    expect(c.knockedUntil).toBe(world.tick + 30);
    c.knockedUntil = world.tick + 180;
    blast();
    expect(c.knockedUntil).toBe(world.tick + 180);
  } finally {
    world.dispose();
  }
});

test('a squad member aiming past the follow leash keeps the regroup response until back in range', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const e = pedestrian(world),
      leader = world.entities.get(1)!.transform,
      ally = (e.civilian!.ally = allyState('soldier'));
    ally.follow = { targetId: 1, slot: 0, minM: 3, maxM: 6, engageM: 18, leashM: 9, moveMs: 6.5 };
    ally.targetId = 42;
    Object.assign(e.transform, { x: leader.x + 12, z: leader.z });
    expect(world.followers.tracking(e)).toEqual(followerTracking);
    e.transform.x = leader.x + 5;
    expect(world.followers.tracking(e)).toBeUndefined();
  } finally {
    world.dispose();
  }
});

test('a trailing guard walks through the cooldown beside a pursuer and plants when the shove is ready', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const ai = world.systems.infected!;
    for (const actor of ai.active) actor.health.current = 0;
    const e = pedestrian(world),
      leader = world.entities.get(1)!.transform,
      ally = (e.civilian!.ally = allyState('soldier'));
    Object.assign(e.transform, { x: 5, z: 0 });
    Object.assign(leader, { x: -7, z: 0 });
    ally.follow = { targetId: 1, slot: 0, minM: 3, maxM: 6, engageM: 18, leashM: 9, moveMs: 6.5 };
    ally.engaged = true;
    ally.targetId = ai.spawn('infected.runner', { x: 6, z: 0 });
    ally.nextAttack = world.tick + 1;
    const move = vi.spyOn(world.followers, 'move').mockReturnValue(true);
    vi.spyOn(world.systems.combat!.query, 'shotVisible').mockReturnValue(true);
    updateAlly(world, e, () => true);
    expect(move.mock.calls.some(([actor, goal]) => actor === e && goal === leader)).toBe(true);
    expect(ally.strikeAt).toBeFalsy();
    move.mockClear();
    world.tick++;
    updateAlly(world, e, () => true);
    expect(move).not.toHaveBeenCalled();
    expect(ally.baton).toBe(true);
    expect(ally.strikeAt).toBeGreaterThan(world.tick);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
});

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
