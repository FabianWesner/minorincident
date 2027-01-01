import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { l2 } from '../../../src/levels/L2/data';
import { loadLevel } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

type P = [number, number];
/** The leaves as they are drawn: 1.18 m, hinged 1.19 m beside the middle and 0.17 m before the door plane, 100 degrees open. */
const leaves = Object.values(l2.rescue.doorways).flatMap(d =>
  [1, -1].map((side): [P, P] => {
    const at = (out: number, aside: number): P => [d.x + d.nx * out + d.nz * aside * side, d.z + d.nz * out + d.nx * aside * side];
    return [at(0.17, 1.19), at(0.17 + 1.162, 1.19 + 0.205)];
  }),
);
const side = (p: P, q: P, r: P) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
const cross = (a: P, b: P, [c, d]: [P, P]) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

test('the people in the market run out through the opening, round the open leaves, and nobody is set down outside', async () => {
  const w = (world = await loadLevel('L2', 1)),
    s = w.systems.missions!.state.l2!;
  w.systems.combat!.damage.god = true;
  // The crew has forced the doors long enough.
  s.phase = 'doors';
  s.atDoorsAt = w.tick - 60 * 60;
  const last = new Map<number, P>(),
    leapt: string[] = [],
    through: string[] = [],
    out = new Map<number, number>();
  for (let i = 0; i < 60 * 20; i++) {
    w.update();
    for (const id of s.trappedIds) {
      const e = w.entities.get(id);
      if (!e?.civilian || e.infected || e.hidden || e.health.current <= 0) {
        last.delete(id);
        continue;
      }
      const at: P = [e.transform.x, e.transform.z],
        from = last.get(id);
      if (from) {
        if (Math.hypot(at[0] - from[0], at[1] - from[1]) > 0.5) leapt.push(`${id} at ${at.map(v => v.toFixed(2))} tick ${i}`);
        if (leaves.some(l => cross(from, at, l))) through.push(`${id} at ${at.map(v => v.toFixed(2))} tick ${i}`);
      }
      last.set(id, at);
      if (!out.has(id) && (at[0] > l2.rescue.doorways.front.x || at[1] > l2.rescue.doorways.loading.z)) out.set(id, i);
    }
  }
  expect(leapt).toEqual([]);
  expect(through).toEqual([]);
  expect(Math.min(...out.values())).toBeLessThan(60);
  // Whoever is still in there was caught in the opening by the first infected, and lies in it.
  const caught = s.trappedIds.filter(id => !out.has(id)).map(id => w.entities.get(id)!.civilian!.state);
  expect(caught.filter(state => state !== 'down')).toEqual([]);
  expect(out.size).toBeGreaterThanOrEqual(s.trappedIds.length - 1);
}, 120_000);
