/** Check actual palette joints and planted sole points from poses.ts --contact. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { survivor } from '../../../src/data/survivor';
import { infectedStrikes } from '../../../src/data/motionTimings';
import { strikeKeys, type StandingMove } from '../../../src/render/characters/motion/strikeKeys';

type Point = [number, number, number];
type Figure = { id: number; joints: Record<string, Point>; forward: Point; soles: Point[] };
const folder = 'test-results/astra/' + (process.argv[2] ?? 'webgpu-high') + '/contact/';
let minWall = Infinity,
  minCourier = Infinity,
  floor = Infinity,
  drift = 0,
  pairs = 0,
  wrists = 0;
for (const move of Object.keys(strikeKeys) as StandingMove[]) {
  const frames: { elapsed: number; joints: Figure[] }[] = JSON.parse(readFileSync(folder + move + '.json', 'utf8'));
  const { windup, recovery } = infectedStrikes[move];
  assert.equal(frames.length, windup + Math.min(42, recovery) + 9);
  for (const [t, frame] of frames.entries()) {
    assert.equal(frame.elapsed, t);
    assert.equal(frame.joints.length, 3);
    for (const [index, figure] of frame.joints.entries()) {
      const { forward, soles, joints } = figure;
      assert.equal(soles.length, 4);
      for (const [n, [x, y, z]] of soles.entries()) {
        floor = Math.min(floor, y);
        const prev = frames[t - 1]?.joints[index]?.soles[n];
        if (prev && Math.max(y, prev[1]) < 0.015) {
          pairs++;
          drift = Math.max(drift, Math.hypot(x - prev[0], z - prev[2]));
        }
      }
      if (index === 2) continue;
      for (const name of ['handL', 'handR']) {
        const [x, , z] = joints[name];
        const [x0, , z0] = joints.root;
        wrists++;
        if (index === 0) minWall = Math.min(minWall, 0.5 - (x - x0) * forward[0] - (z - z0) * forward[2]);
        else minCourier = Math.min(minCourier, Math.hypot(x - 1.08 * Math.SQRT1_2, z + 1.08 * Math.SQRT1_2) - survivor.radius);
      }
    }
  }
}
console.log(folder, { wrists, minWall, minCourier, pairs, drift, floor });
assert.ok(minWall >= 0.13 && minCourier >= 0.13);
assert.ok(pairs > 5000 && drift < 0.005 && floor >= -0.005);
