import { expect, test } from 'vitest';
import { l6, l6Doors } from '../../../src/levels/L6/data';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { runLevel } from '../../../tools/sim-runner/levels';
import { l6Of } from '../../../src/levels/L6/access';
import { throughDoor } from '../../../src/levels/L6/subway/doorways';
import { loadMission } from '../../../tools/sim-runner/load';

/** Half the width of a body as it is drawn. */
const body = 0.35;

test('the infected come through the doors, the defence has no empty stretch, and the group keeps off the walls and out of her way', async () => {
  const { escalator, tunnel } = l6,
    known = new Set<number>(),
    nowhere: string[] = [];
  let past = 0,
    onStairs = 0,
    idle = 0,
    longest = 0,
    open = 0,
    run = 0,
    announced = NaN,
    left = NaN;
  const report = await runLevel('L6', 'complete', 1, undefined, 'auto', undefined, undefined, 0, {
    onTick: (w: SimWorld) => {
      const s = w.systems.missions!.state.l6!,
        p = w.entities.get(1)!.transform,
        live = w.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden);
      if (s.phase === 'first' || s.phase === 'fails') {
        idle = live.length ? 0 : idle + 1;
        longest = Math.max(longest, idle);
        if (s.overrunAt) announced = s.overrunAt;
      }
      if (s.phase === 'retreat' && Number.isNaN(left)) left = w.tick;
      for (const e of live) {
        if (known.has(e.id)) continue;
        known.add(e.id);
        // Those of the waves begin in an opening, those who were bitten where they stood.
        const { x, z } = e.transform;
        if (s.spawnLog.some(row => row.id === e.id) && !l6Doors.some(d => Math.abs(d.x - x) < 2.4 && Math.abs(z - l6.tunnel.z) > 2.9))
          nowhere.push(`${e.id} at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
      let between = false;
      for (const r of s.survivors) {
        const e = w.entities.get(r.id);
        if (r.status !== 'following' || !e || e.hidden) continue;
        const { x, z } = e.transform,
          off = Math.abs(z - tunnel.z);
        if (x > escalator.from + 0.4 && x < escalator.to) {
          onStairs++;
          past = Math.max(past, off + body - escalator.half);
        }
        if (x > p.x + 0.4 && x < p.x + 6 && off < 0.6 + body - 0.05) between = true;
      }
      if (s.phase === 'retreat' && p.x > 40 && p.x < 240 && Math.abs(p.z - tunnel.z) < 1 && !l6.gates.some(x => Math.abs(x - p.x) < 9)) {
        run++;
        if (!between) open++;
      }
    },
  });
  console.log(`[l6-arrivals] ${JSON.stringify({ past, onStairs, longest: longest / 60, open: open / run, announced, left, nowhere })}`);
  expect(report.completed).toBe(true);
  expect(nowhere).toEqual([]);
  expect(onStairs).toBeGreaterThan(100);
  expect(past, 'metres a body reaches into the side wall of the escalator').toBeLessThanOrEqual(0.05);
  expect(longest / 60, 'seconds without a living infected').toBeLessThanOrEqual(5);
  expect(open / run, 'share of the walk with 1.2 m open before her').toBeGreaterThan(0.7);
  if (!Number.isNaN(announced)) expect(left - announced).toBeGreaterThanOrEqual(l6.breach.callS * 60);
}, 600_000);

test('a death in the defence brings her back to the knocking, not to the long wait', async () => {
  const { world } = await loadMission('L6', 1);
  try {
    const s = () => world.systems.missions!.state.l6!;
    for (let i = 0; i < 90 * 60 && s().phase === 'shelter'; i++) world.update();
    for (let i = 0; i < 120; i++) world.update();
    expect(world.systems.missions!.state.checkpoint).toBe('defence');
    world.systems.player!.damage(1e6, world.tick, true);
    for (let i = 0; i < 400 && world.entities.get(1)!.health.current === 0; i++) world.update();
    expect(s().phase).toBe('shelter');
    expect((s().breach1At - world.tick) / 60).toBeLessThanOrEqual(4);
  } finally {
    world.dispose();
  }
}, 300_000);

test('who waits behind a hatch stays there while it is shut, and comes out in his turn when it breaks', async () => {
  const { world, mission } = await loadMission('L6', 1);
  try {
    world.systems.combat!.damage.god = true;
    const controller = l6Of(mission)!,
      entry = controller.s.entries!.find(e => e.door === 2)!,
      door = l6Doors[2],
      ai = world.systems.infected!,
      row = [0, 1, 2].map(() => world.entities.get(ai.spawn('infected.runner', { x: door.x, z: l6.tunnel.z }))!);
    for (const e of row) throughDoor(controller, 2, e);
    const way = controller.s.doorways![2],
      outside = () => row.filter(e => (e.transform.z - way.z) * way.nz > 0).length;
    for (let i = 0; i < 300 && !outside(); i++) world.update();
    expect(outside(), 'the first is through').toBe(1);
    world.entities.get(entry.switchId!)!.interactable!.completed = true;
    for (let i = 0; i < 240; i++) world.update();
    expect(entry.closedAt).toBeGreaterThan(0);
    expect(outside(), 'nobody walks through the shut hatch').toBe(1);
    entry.brokenAt = world.tick;
    controller.setHatchBlocked(2, false);
    const ticksWith = [0, 0, 0, 0];
    for (let i = 0; i < 300; i++) {
      world.update();
      ticksWith[outside()]++;
    }
    expect(outside()).toBe(3);
    expect(ticksWith[2], 'one behind the other').toBeGreaterThan(20);
  } finally {
    world.dispose();
  }
});
