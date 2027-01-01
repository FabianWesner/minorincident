import { expect, test } from 'vitest';
import { l7Encounters, l7Mouth } from '../../../src/levels/L7/data';
import { l7DepartureOf } from '../../../src/levels/L7/services';
import { lineRules } from '../../../src/levels/L7/lineRules';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { runLevel } from '../../../tools/sim-runner/levels';
import { loadMission } from '../../../tools/sim-runner/load';

test('the run has a checkpoint about its middle, and at the bus they come for her until the door shuts', async () => {
  const checkpoints = new Map<string, number>();
  let boarding = 0,
    near = 0,
    quiet = 0,
    longest = 0,
    start = NaN,
    roundBy = 0;
  const seen: string[] = [],
    watching = new WeakSet<SimWorld>();
  const report = await runLevel('L7', 'complete', 1, undefined, 'auto', undefined, undefined, 0, {
    onTick: (w: SimWorld) => {
      if (!watching.has(w)) {
        watching.add(w);
        const { solids } = w,
          relocate = solids.relocate.bind(solids);
        solids.relocate = (e, to, why, ...rest) => {
          const from = { ...e.transform },
            unwatched = (at: { x: number; y: number; z: number }) => w.systems.infected!.director.unwatched(at, at.y - 0.7),
            hidden = [from, to].map(unwatched),
            went = relocate(e, to, why, ...rest);
          if (why === 'l7.yards' && went) {
            roundBy++;
            if (hidden.includes(false)) seen.push(`${e.id} ${hidden}`);
          }
          return went;
        };
      }
      const p = w.entities.get(1)!.transform,
        { checkpoint } = w.systems.missions!.state;
      if (Number.isNaN(start)) start = p.x;
      if (checkpoint && !checkpoints.has(checkpoint)) checkpoints.set(checkpoint, p.x);
      if (l7DepartureOf(w)?.state.phase !== 'boarding') return;
      boarding++;
      const close = w.systems.infected!.active.some(
        e => e.health.current > 0 && !e.hidden && !e.corpse && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 14,
      );
      if (close) near++;
      quiet = close ? 0 : quiet + 1;
      longest = Math.max(longest, quiet);
    },
  });
  console.log(`[l7-long-run] ${JSON.stringify({ checkpoints: [...checkpoints], boarding, near, longest, roundBy, deaths: report.deaths })}`);
  expect(report.completed).toBe(true);
  expect(seen, 'nobody is moved before her eyes').toEqual([]);
  const middle = checkpoints.get('town-edge')!;
  expect(middle).toBeLessThanOrEqual(l7Encounters.townEdge.x);
  // From the exit to the bus at x -70 and back past it: neither half is longer than 220 m.
  expect(start - middle).toBeLessThan(220);
  expect(boarding).toBeGreaterThan(0);
  expect(longest / 60, 'seconds at the bus with nobody near her').toBeLessThanOrEqual(5);
}, 600_000);

test('a restart does not play the opening text again', async () => {
  const { world, mission } = await loadMission('L7', 1);
  try {
    for (let i = 0; i < 30; i++) world.update();
    world.systems.player!.damage(1e6, world.tick, true);
    for (let i = 0; i < 400 && world.entities.get(1)!.health.current === 0; i++) world.update();
    expect(world.entities.get(1)!.health.current).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) world.update();
    expect(mission.state.subtitle?.id).not.toBe('L7.start');
  } finally {
    world.dispose();
  }
});

test('the text about the launcher holds only until she has it', async () => {
  const { world, mission } = await loadMission('L7', 1);
  try {
    expect(lineRules['L7.start']!.holds!(world)).toBe(true);
    mission.loadCheckpoint('rocket');
    for (let i = 0; i < 5; i++) world.update();
    expect(lineRules['L7.start']!.holds!(world)).toBe(false);
  } finally {
    world.dispose();
  }
});

test('the way she runs leads past the metro mouth, not under its roof, and the supplies lie outside the ring at the bus', async () => {
  const { world, mission } = await loadMission('L7', 1);
  try {
    expect(l7Mouth.x - 6).toBeGreaterThan(world.entities.get(1)!.transform.x);
    const ring = mission.anchor('l7-bus-boarding');
    for (const [x, z] of l7Encounters.medkits.positions) expect(Math.hypot(x - ring.x, z - ring.z)).toBeGreaterThan((ring.radius ?? 0) + 0.8);
  } finally {
    world.dispose();
  }
});
