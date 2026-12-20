/** Check the raw Scene Lab receipts before encoding. A live attack spans multiple samples. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const webgpu = process.argv.includes('--webgpu');
const root = webgpu ? 'test-results/astra/webgpu-reel' : 'test-results/astra/reel';
const history = readFileSync(root + '/high-z1/pack.json', 'utf8');
const frames: [number, string, number, string][][] = JSON.parse(history);
assert.equal(frames.length, 360);
const actors = new Map<number, Map<number, string>>();
for (const frame of frames) {
  assert.equal(frame.length, 6);
  for (const [id, state, attack, move] of frame) {
    if (state !== 'attack') continue;
    assert.ok(move);
    if (!actors.has(id)) actors.set(id, new Map());
    actors.get(id)!.set(attack, move);
  }
}
assert.equal(actors.size, 6);
for (const [id, attempts] of actors) {
  const moves = [...attempts.values()];
  assert.ok(
    moves.every((m, i) => m !== moves[i - 1]),
    'Repeated move for ' + id,
  );
  console.log(id, moves.length, 'attacks, distinct moves', new Set(moves).size);
}

type Point = [number, number, number];
if (!webgpu)
  for (const name of ['high-z1', 'high-z1.5', 'low-z1', 'low-z1.5']) {
    const dir = root + '/' + name;
    assert.ok(readFileSync(dir + '/pack.json', 'utf8') === history, 'Pack history mismatch for ' + name);
    const last = new Map<number, Point[]>();
    let pairs = 0,
      drift = 0,
      floor = Infinity;
    for (let n = 0; n < 140; n++) {
      const figures: { id: number; soles: Point[] }[] = JSON.parse(readFileSync(dir + '/poses/' + n + '.json', 'utf8'));
      assert.equal(figures.length, 12);
      for (const { id, soles } of figures) {
        assert.equal(soles.length, 4);
        for (const [index, [x, y, z]] of soles.entries()) {
          floor = Math.min(floor, y);
          const prev = last.get(id)?.[index];
          if (prev && Math.max(prev[1], y) < 0.015) {
            pairs++;
            drift = Math.max(drift, Math.hypot(x - prev[0], z - prev[2]));
          }
        }
        last.set(id, soles);
      }
    }
    console.log(name, { pairs, drift, floor });
  }

if (webgpu) {
  // At 12 fps a whole step can fit between two samples. Check every rendered tick.
  type Actor = { id: number; soles: Point[]; hands: Point[]; hip: Point; state: string; move: string; speed: number };
  const ticks: Actor[][] = JSON.parse(readFileSync(root + '/high-z1/pack-poses.json', 'utf8'));
  assert.equal(ticks.length, 1800);
  let minWrist = Infinity,
    minHip = Infinity,
    minFloor = Infinity,
    maxFlight = 0,
    drift = 0,
    pairs = 0,
    large = 0;
  let worst: unknown;
  const prev = new Map<number, Actor>();
  for (const [tick, figures] of ticks.entries()) {
    for (const f of figures) {
      const last = prev.get(f.id);
      if (f.state === 'attack') {
        const height = Math.min(...f.soles.map(p => p[1]));
        minFloor = Math.min(minFloor, height);
        maxFlight = Math.max(maxFlight, height);
      }
      minHip = Math.min(minHip, f.hip[1]);
      for (const [x, , z] of f.hands) minWrist = Math.min(minWrist, Math.hypot(x, z));
      for (const [i, [x, y, z]] of f.soles.entries()) {
        const p = last?.soles[i];
        if (!p || Math.max(y, p[1]) >= 0.015) continue;
        pairs++;
        const diff = Math.hypot(x - p[0], z - p[2]);
        if (diff > 0.015) large++;
        if (diff > drift) {
          drift = diff;
          worst = { id: f.id, tick, move: f.move, speed: f.speed };
        }
      }
      prev.set(f.id, f);
    }
  }
  console.log({ minWrist, minHip, minFloor, maxFlight, drift, pairs, large, worst });
}
