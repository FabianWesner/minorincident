// PO 12-16 (L8 escape, "Game performance is super low", sim 34-54 ms/frame): 45 followers bunched at the gorilla corpse
// ran the 512-node corpse detour search every tick while the courier walked on. A search that finds no detour now
// waits half a second before the next try.
import { expect, test } from 'vitest';

test('corpse detour: a failed search returns null and the follower waits 30 ticks before searching again', async () => {
  const { HeadlessGame } = await import('../../tools/headless/session');
  const { corpseDetour } = await import('../../src/sim/steering/corpseDetour');
  const { followerGoal } = await import('../../src/sim/followers/goal');
  const game = new HeadlessGame();
  await game.load({ level: 'L8' as never });
  const w = game.world!;
  const follower = [...w.entities.iterate()].find(e => e.civilian?.survivor)!;
  const s = follower.civilian!.survivor!;
  s.mode = 'follow';
  // Gorilla yard (zone 46..74 x -46..-18): the follower beside a dead gorilla, its goal far outside behind the fences.
  Object.assign(follower.transform, { x: 60, z: -30 });
  w.spatial.set(follower.id, 60, -30);
  const gorilla = w.systems.infected!.spawn('infected.gorilla', { x: 61, z: -28.8 }, { state: 'idle' }),
    body = w.entities.get(gorilla)!;
  body.health.current = 0;
  Object.assign(body.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
  w.systems.infected!.settle(body);
  const { solidLargeCorpse } = await import('../../src/sim/world/actorContact');
  expect(solidLargeCorpse(body, w)).toBe(true);
  const goal = { x: 95, z: 12 };
  expect(corpseDetour(w, follower, goal)).toBeNull();
  expect(corpseDetour(w, follower, { x: follower.transform.x, z: follower.transform.z })).toBeUndefined();
  const nav = w.systems.infected!.nav;
  followerGoal(w, follower, goal, 3, 0.5, nav);
  expect(s.corpseHold).toBe(30);
  expect(s.corpseRoute).toBeUndefined();
  for (let i = 29; i >= 0; i--) {
    followerGoal(w, follower, goal, 3, 0.5, nav);
    expect(s.corpseHold).toBe(i);
  }
  // The hold has run out: the next call searches again (and fails again).
  followerGoal(w, follower, goal, 3, 0.5, nav);
  expect(s.corpseHold).toBe(30);
  game.dispose();
}, 60_000);
