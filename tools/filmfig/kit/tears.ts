// Skin that a figure shows on purpose: the large tears of an infected (wardrobe/torn.py), written by the build into <figure>.json as capsules [end, end, radius] in the rest pose, no wider than the tear.
// For shoulder.ts and layers.ts. --tears=none leaves them out, --tears=beside moves them one width aside: on a torn figure both have to make the check BAD, or it would not see a tear at all.
import { existsSync, readFileSync } from 'node:fs';

type V = [number, number, number];
export function tears(file: string, args: string[]): { inside: (p: V) => boolean; told: string } {
  const json = file.replace(/\.glb$/, '.json'), all = (existsSync(json) ? (JSON.parse(readFileSync(json, 'utf8')).tears ?? []) : []) as [V, V, number][], how = args.find(a => a.startsWith('--tears='))?.slice(8);
  if (how && !['none', 'beside'].includes(how)) throw Error(`--tears=${how}: known are none and beside`);
  const L = how === 'none' ? [] : how === 'beside' ? all.map(([a, b, r]) => [[a[0], a[1] + 2 * r + Math.abs(a[1] - b[1]), a[2]], [b[0], b[1] + 2 * r + Math.abs(a[1] - b[1]), b[2]], r] as [V, V, number]) : all;
  const inside = (p: V) => L.some(([a, b, r]) => { const d = b.map((v, i) => v - a[i]), q = p.map((v, i) => v - a[i]), t = Math.max(0, Math.min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1))); return Math.hypot(...q.map((v, i) => v - t * d[i])) < r; });
  return { inside, told: all.length ? `${all.length} tear(s) shown on purpose${how ? `, for the test of the check: ${how}` : ''}` : '' };
}
