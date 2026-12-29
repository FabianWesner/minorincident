import type { Bones, Spec } from './secondary';

/** Old files have only shin and thigh contacts. A skirt or dress hangs from a waistband
 * carried by the hips. Coats, aprons and robes also take their motion from the trunk. */
export function shod(spec: Spec, { bind, parents }: Bones): Spec {
  const waist = spec.chains.filter(c => c.follow && c.follow.length > 1 && c.hits?.includes('shinL'));
  if (!waist.length || !waist.every(c => c.follow![0].some(([j, w]) => j === c.parent && w > 0.8))) return spec;

  const solids = [...spec.solids], shoes = new Map<string, string>();
  for (const shin of spec.solids) {
    if (!/^shin[LR]$/.test(shin.name)) continue;
    const name = shin.name.replace('shin', 'foot');
    const foot = parents.indexOf(shin.joint), toe = parents.indexOf(foot);
    if (foot < 0 || toe < 0 || solids.some(s => s.name === name)) continue;
    // In the bind pose the sole is on the floor. Use ankle height for thickness
    // and the horizontal ankle-to-toe span for length, width and direction.
    const a = bind[foot], x = bind[toe][0] - a[0], z = bind[toe][2] - a[2], length = Math.hypot(x, z);
    if (length < 1e-3 || a[1] <= 0) continue;
    const u = x / length, w = z / length, high = a[1] / 2;
    solids.push({ name, joint: foot, at: [a[0] + 0.25 * x, high, a[2] + 0.25 * z], axes: [[w, 0, -u], [u, 0, w], [0, 1, 0]], half: 0.49 * length, wide: 0.4 * length, deep: 1.1 * high });
    shoes.set(shin.name, name);
  }
  const chains = spec.chains.map(c => waist.includes(c) && c.hits ? { ...c, hits: [...c.hits, ...c.hits.flatMap(h => shoes.get(h) ?? [])] } : c);
  return { ...spec, solids, chains };
}
