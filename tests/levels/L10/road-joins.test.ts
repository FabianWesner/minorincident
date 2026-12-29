import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { roadJoins, roadRibbon, bendR, type Span } from '../../../src/levels/L10/views/roadJoins';
import { polysCut } from '../../../src/content/districts/laneClearance';
import { cureDistrictDecor } from '../../../src/levels/L10/decor';
import { cureRoadLanes, shoulderM } from '../../../src/levels/L10/streets';
import { sections, serviceYards } from '../../../src/levels/L10/views/roadPrint';

// PO L10 6cfd8e02: "Why is this not a regular road curve?" Two straight strips met at a hard corner with the kerb, verge and
// lane lines overlapping. Bends are curves now and junctions share one patch: nothing is painted twice, nothing is cut off.
const layout = JSON.parse(readFileSync('public/assets/layouts/D-CURE.layout.json', 'utf8')) as DistrictLayout;
type P = [number, number];
const inside = (p: P, t: P[], strict: boolean) => {
  const d = (q: P, u: P, v: P) => (q[0] - v[0]) * (u[1] - v[1]) - (u[0] - v[0]) * (q[1] - v[1]);
  const [a, b, c] = t,
    s = [d(p, a, b), d(p, b, c), d(p, c, a)],
    e = strict ? 1e-6 : -1e-6;
  return s.every(v => v > e) || s.every(v => v < -e);
};
function triangles(spans: Span[], widen: number): P[][] {
  const r = roadRibbon(spans, 0, widen, 36);
  const out: P[][] = [];
  for (let i = 0; i < r.tris.length; i += 3) out.push([0, 1, 2].map(k => [r.pos[r.tris[i + k] * 3], r.pos[r.tris[i + k] * 3 + 2]] as P));
  return out;
}

test('L10 roads: every bend is a curve and no road surface is painted twice', () => {
  const spans = sections(layout);
  const joins = roadJoins(spans);
  expect(joins.filter(j => j.kind === 'bend').length).toBeGreaterThanOrEqual(20);
  for (const j of joins.filter(j => j.kind === 'bend')) expect(j.r, `bend ${j.at}`).toBeGreaterThanOrEqual(bendR(6) - 1e-6);
  for (const widen of [0, 1.65]) {
    const tris = triangles(spans, widen);
    let doubled = 0;
    for (const sp of spans)
      for (let t = 0.3, L = Math.hypot(sp.b[0] - sp.a[0], sp.b[1] - sp.a[1]); t < L; t += 1.3)
        for (const lat of [-2.5, 0, 2.5]) {
          const ux = (sp.b[0] - sp.a[0]) / L,
            uz = (sp.b[1] - sp.a[1]) / L;
          const p: P = [sp.a[0] + ux * t - uz * lat, sp.a[1] + uz * t + ux * lat];
          if (tris.filter(tri => inside(p, tri, true)).length > 1) doubled++;
        }
    expect(doubled, `overpainted samples, widen ${widen}`).toBe(0);
  }
});

test('L10 roads: the route centre line (nav polyline) stays on asphalt through every bend and junction', () => {
  const edges = layout.roads.edges.flatMap(e => e.points.slice(1).map((b, i) => ({ a: e.points[i], b, width: e.laneWidth })));
  const tris = triangles(sections(layout), 0);
  const holes: string[] = [];
  for (const sp of edges)
    for (let t = 0, L = Math.hypot(sp.b[0] - sp.a[0], sp.b[1] - sp.a[1]); t <= L; t += 0.5) {
      const p: P = [sp.a[0] + ((sp.b[0] - sp.a[0]) * t) / L, sp.a[1] + ((sp.b[1] - sp.a[1]) * t) / L];
      if (!tris.some(tri => inside(p, tri, false))) holes.push(p.map(v => v.toFixed(1)).join(','));
    }
  expect(holes).toEqual([]);
  expect(serviceYards([]).length).toBeGreaterThan(0);
});

test('L10 decor fitting knows every layout road (cureRoadLanes covers each layout road edge)', () => {
  const same = (p: [number, number], q: readonly [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;
  const missing = layout.roads.edges.flatMap(e =>
    e.points
      .slice(1)
      .map((b, i) => [e.points[i], b] as const)
      .filter(([a, b]) => !cureRoadLanes.some(l => (same(a, l.a) && same(b, l.b)) || (same(a, l.b) && same(b, l.a))))
      .map(([a, b]) => `${e.id} ${a}->${b}`),
  );
  // Region routes carry the sinkhole rim points the shipped layout leaves out (layout.py UNDRESSED_ROUTE_POINTS); the lanes keep the straight road too.
  expect(missing).toEqual([]);
});

test('corn beds clear the paved shoulder and access aprons along the entire route', () => {
  const decor = cureDistrictDecor('D-CURE', layout.placements)!;
  const paving = [...triangles(sections(layout), shoulderM), ...triangles(serviceYards(decor), 0)];
  const plots = decor.filter(p => p.assetId === 'veg.corn-block');
  expect(plots.length).toBeGreaterThan(0);
  const hits = plots.filter(({ position: [x, , z], visualAabb: { min, max }, scale }) => {
    const dx = ((max[0] - min[0]) * scale[0]) / 2;
    const dz = ((max[2] - min[2]) * scale[2]) / 2;
    const box: P[] = [
      [x - dx, z - dz],
      [x + dx, z - dz],
      [x + dx, z + dz],
      [x - dx, z + dz],
    ];
    return paving.some(tri => polysCut(box, tri));
  });
  expect(hits.map(p => p.id)).toEqual([]);
});
