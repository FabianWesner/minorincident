/** Compute the report's hip-relative pose distances on Scene Lab world joint samples. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Joints = Record<string, number[]>;
const parts = 'head armL armR foreArmL foreArmR handL handR shinL shinR footL footR'.split(' ');
const phase = process.argv[2] ?? 'after';
const load = (file: string) => JSON.parse(readFileSync(join('test-results/hitloc', file + '.json'), 'utf8'));
function poses(scene: string, frame: number) {
  const people: { id: number; joints: Joints }[] = load(phase + '/' + scene + '/' + String(frame).padStart(4, '0'));
  return people.sort((a, b) => a.id - b.id).map(actor => actor.joints);
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const square = (a: Joints, b: Joints, part: string) => a[part].reduce((sum, x, i) => sum + (x - a.hip[i] - b[part][i] + b.hip[i]) ** 2, 0);
function separation(actors: Joints[]) {
  const pairs = actors.flatMap((a, i) => actors.slice(i + 1).map(b => Math.sqrt(mean(parts.map(p => square(a, b, p))))));
  return (100 * mean(pairs)).toFixed(2);
}
const flinch: { poses: Record<string, Joints[]>; times: number[] } = load('flinch-' + phase);
for (const [name, actors] of Object.entries(flinch.poses)) console.log(name, separation(actors));
const times = flinch.times.sort((a, b) => a - b);
console.log('ms mean, median, p95', mean(times), times[Math.floor(times.length / 2)], times[Math.floor(times.length * 0.95)]);
for (const zoom of [1, 1.5]) {
  for (const weapon of ['handgun', 'shotgun']) {
    const rows = [1, 6, 14].map(i => poses(weapon + '-' + zoom, i));
    for (const start of [0, 6])
      console.log(
        weapon,
        zoom,
        start ? 'walking' : 'standing',
        rows.map(row => separation(row.slice(start, start + 6))),
      );
  }
  if (phase === 'before') continue;
  const scenes = [0, 1, 2, 3].map(n => 'axe-' + n + '-' + zoom);
  console.log(
    'axe',
    zoom,
    [3, 12, 24].map(i => separation(scenes.map(scene => poses(scene, i)[0]))),
  );
  for (const scene of scenes) {
    const contact = load(phase + '/' + scene + '/track')[3];
    const delta = contact.tips[0].map((x: number, i: number) => x - contact.hits[0].point[i]);
    console.log(scene, contact.hits[0].zone, 'cm', 100 * Math.hypot(...delta));
  }
}
