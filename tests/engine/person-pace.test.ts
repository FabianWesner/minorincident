import { expect, test } from 'vitest';
import { FIXED_DT } from '../../src/core/Clock';
import { emptyInput } from '../../src/core/InputFrame';
import { maxPersonMs } from '../../src/sim/body/motion';
import { missionControls } from '../../src/sim/missions/controls';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { actorRadius } from '../../src/sim/world/actorContact';
import { l2 } from '../../src/levels/L2/data';
import { loadMission } from '../../tools/sim-runner/load';

/** The longest step of one tick, with a hair for rounding. */
const longest = maxPersonMs * FIXED_DT + 1e-6;

/** Plays on and gives the longest step anybody of `ids` made in one tick. */
function longestStep(world: SimWorld, ids: readonly number[], ticks: number, input?: () => void): number {
  let most = 0;
  for (let t = 0; t < ticks; t++) {
    const was = ids.map(id => ({ ...world.entities.get(id)!.transform }));
    input?.();
    world.update();
    ids.forEach((id, i) => {
      const now = world.entities.get(id)!.transform;
      most = Math.max(most, Math.hypot(now.x - was[i].x, now.z - was[i].z));
    });
  }
  return most;
}

test('whoever stands in the gateway when the checkpoint gate closes steps out of it, it does not push him', async () => {
  const { world, mission } = await loadMission('L2', 1);
  const s = mission.state.l2!,
    { gateX, gateZ } = l2.checkpoint,
    z = (gateZ[0] + gateZ[1]) / 2,
    id = s.trappedIds.find(i => !world.entities.get(i)!.hidden)!;
  world.update();
  s.radioAt = world.tick;
  s.crossedAt = world.tick;
  s.phase = 'checkpoint';
  missionControls(world).teleport(1, { x: gateX + 3, z });
  missionControls(world).teleport([...world.entities.iterate()].find(e => e.companion)!.id, { x: gateX + 3.5, z: z - 1.5 });
  missionControls(world).teleport(id, { x: gateX - 0.2, z: z + 1.5 });
  const e = world.entities.get(id)!;
  let most = 0;
  for (let t = 0; t < 90; t++) {
    const { x, z: was } = e.transform;
    world.update();
    if (t) most = Math.max(most, Math.hypot(e.transform.x - x, e.transform.z - was));
  }
  expect(s.gateClosedAt).toBeTruthy();
  expect(most).toBeLessThanOrEqual(longest);
  expect(Math.abs(e.transform.x - gateX)).toBeGreaterThan(0.55);
  world.dispose();
}, 120_000);

test('in the tunnel nobody is thrown out of the way of the courier, and she still gets through', async () => {
  const { world, mission } = await loadMission('L6', 1);
  mission.loadCheckpoint('mid-tunnel');
  const p = world.entities.get(1)!.transform,
    ids = mission.state.l6!.survivors.filter(r => r.status === 'following').map(r => r.id);
  // Two stand right against her, as when a running column stops behind her.
  missionControls(world).teleport(ids[0], { x: p.x + 0.5, z: p.z + 0.1 });
  missionControls(world).teleport(ids[1], { x: p.x + 0.8, z: p.z - 0.2 });
  const from = p.x;
  const most = longestStep(world, ids, 180, () => world.applyInput({ ...emptyInput(), move: { x: 1, z: 0 } } as never, 'keyboard'));
  expect(most).toBeLessThanOrEqual(longest);
  expect(world.entities.get(1)!.transform.x - from).toBeGreaterThan(8);
  world.dispose();
}, 120_000);

test('an Alpha that dies in a crowd does not throw the people beside it', async () => {
  const { world, mission } = await loadMission('L6', 1);
  mission.loadCheckpoint('mid-tunnel');
  const ids = mission.state.l6!.survivors.filter(r => r.status === 'following').map(r => r.id),
    at = { ...world.entities.get(ids[0])!.transform },
    alpha = world.entities.get(world.systems.infected!.spawn('infected.alpha', { x: at.x, z: at.z }, { state: 'idle' }))!;
  missionControls(world).teleport(alpha.id, { x: at.x, z: at.z });
  // Shoulder to shoulder round it.
  ids
    .slice(0, 5)
    .forEach((id, i) => missionControls(world).teleport(id, { x: at.x + Math.cos(i * 1.25) * 1.05, z: at.z + Math.sin(i * 1.25) * 1.05 }));
  world.update();
  world.systems.combat!.damage.apply({
    attackId: 1,
    actionId: 'test',
    sourceId: 1,
    targetId: alpha.id,
    origin: at,
    direction: { x: 1, z: 0 },
    base: 1e6,
    multiplier: 1,
    type: 'bullet',
    knockback: 0,
    stagger: 0,
  });
  expect(alpha.health.current).toBeLessThanOrEqual(0);
  expect(longestStep(world, ids.slice(0, 5), 60)).toBeLessThanOrEqual(longest);
  // Once nobody is wedged beside it any more it lies there at its full size.
  ids.slice(0, 5).forEach((id, i) => missionControls(world).teleport(id, { x: at.x + 8 + i, z: at.z }));
  for (let t = 0; t < 30; t++) world.update();
  expect(actorRadius(alpha)).toBe(1);
  world.dispose();
}, 120_000);
