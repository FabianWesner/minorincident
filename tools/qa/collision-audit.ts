/**
 * Walk-through audit: drawn walls the simulation lets a body stand in (PO 12-15, L6: "I can walk through the wall").
 *
 * For every level the drawn placements of the native world (the resolved district decay, the same list the renderer
 * builds) are sampled on their body-height, near-vertical mesh faces (render model LOD0, placement transform as in
 * DistrictBuild / placementColliders). Each sample is probed with the simulation's own occupancy query
 * (`solids.clear`, statics only, a 0.3 m body centred on the face, next to floor reachable from the level start). A drawn face with no solid there is a place
 * where the courier walks through drawn geometry. Samples are grouped per placement; the report lists the free wall
 * area and where it is.
 *
 *   npx tsx tools/qa/collision-audit.ts [--levels L1,L6] [--min-area 0.5] [--out test-results/collision-audit/report.json]
 *
 * Render-only decor (flowers, ground cover), pushable props (dynamic hulls, not statics) and cutaway roof groups are
 * reported in their own buckets, not as offenders. Floors (leaving drawn floor) are not covered by this audit.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Matrix4, Vector3 } from 'three';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { pushableProps } from '../../src/data/pushableProps';
import { assetView } from '../../src/assets/viewTraits';
import type { Placement } from '../../src/content/districts/types';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { assetIO } from '../assets/io';
import { loadLevel } from '../sim-runner/load';
import type { LevelId } from '../../src/sim/level/level';

/** A body-height wall sample in the asset frame (metres) with the triangle area it stands for. */
interface Sample {
  p: [number, number, number];
  area: number;
  /** From a face taller than 0.35 m (a wall, column or side); short faces are stair risers, ledges and trim. */
  tall: boolean;
}
export interface Offender {
  level: string;
  placement: string;
  assetId: string;
  kind: 'solid' | 'decor' | 'pushable';
  /** Drawn body-height wall area (faces taller than 0.35 m) with no simulation solid (m²) and its share of the placement's
   * body-height walls. */
  freeArea: number;
  /** The same for short faces (stair risers, ledges, trim): legs clip through steps the simulation does not know. */
  freeLowArea: number;
  share: number;
  /** World bounds of the free samples (x, y, z). */
  min: [number, number, number];
  max: [number, number, number];
  position: [number, number, number];
  /** The largest free patches on a 1 m world grid: cell centre and free area (m²). */
  spots: { x: number; z: number; area: number }[];
}
type ManifestEntry = { id: string; glb?: string; animatedNodes?: string[] };
/** A courier (radius 0.35) centred on the drawn face with nothing solid within 0.3 m has half her body in the wall. */
const probeRadius = 0.3;
const entries = new Map((manifest as ManifestEntry[]).map(e => [e.id, e]));

/** Deterministic barycentric points: centroid plus a fixed low-discrepancy set. */
const bary: [number, number][] = Array.from({ length: 64 }, (_, i) => {
  if (i === 0) return [1 / 3, 1 / 3];
  let a = (i * 0.7548776662) % 1,
    b = (i * 0.569840291) % 1;
  if (a + b > 1) [a, b] = [1 - a, 1 - b];
  return [a, b];
});

/**
 * Near-vertical body-height faces of a model (asset frame), area-weighted samples at ~1 per `density` m².
 * Cutaway `roof` groups (visual only, they lift when the courier steps in) and animated nodes (doors) are skipped,
 * like the static collision bake.
 */
export async function wallSamples(path: string, skipNodes: readonly string[] = [], density = 0.08): Promise<Sample[]> {
  const io = await assetIO(),
    doc = await io.read(path),
    out: Sample[] = [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = new Vector3(),
    e1 = new Vector3(),
    e2 = new Vector3();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    let skip = false;
    for (let q: typeof node | null = node; q; q = q.getParentNode())
      if (q.getName() === 'roof' || skipNodes.includes(q.getName())) skip = true;
    if (skip) continue;
    const m = new Matrix4().fromArray(node.getWorldMatrix());
    for (const primitive of mesh.listPrimitives()) {
      const pos = primitive.getAttribute('POSITION');
      if (!pos || primitive.getMode() !== 4) continue;
      const idx = primitive.getIndices(),
        count = idx?.getCount() ?? pos.getCount(),
        v: number[] = [];
      const at = (i: number, target: Vector3) => target.fromArray(pos.getElement(idx ? idx.getScalar(i) : i, v)).applyMatrix4(m);
      for (let i = 0; i + 2 < count; i += 3) {
        at(i, a);
        at(i + 1, b);
        at(i + 2, c);
        const lo = Math.min(a.y, b.y, c.y),
          hi = Math.max(a.y, b.y, c.y);
        if (hi < 0.3 || lo > 2.2) continue;
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
        const area = n.length() / 2;
        if (area < 1e-4 || Math.abs(n.y) / (2 * area) > 0.35) continue;
        const k = Math.min(bary.length, Math.max(1, Math.round(area / density)));
        for (let s = 0; s < k; s++) {
          const [u, w] = bary[s];
          const y = a.y + (b.y - a.y) * u + (c.y - a.y) * w;
          if (y < 0.3 || y > 2.2) continue;
          out.push({
            p: [a.x + (b.x - a.x) * u + (c.x - a.x) * w, y, a.z + (b.z - a.z) * u + (c.z - a.z) * w],
            area: area / k,
            tall: hi - lo >= 0.35,
          });
        }
      }
    }
  }
  return out;
}

const cache = new Map<string, Promise<Sample[]>>();
function samplesFor(assetId: string): Promise<Sample[]> | undefined {
  const entry = entries.get(assetId);
  if (!entry?.glb) return undefined;
  // Bay leaves the renderer raises out of the body band (fireStationBays.ts) are open, like animated doors.
  const skip = [...(entry.animatedNodes ?? []), ...(assetView(assetId)?.openBays ?? [])];
  const key = `${entry.glb}|${skip.join(',')}`;
  if (!cache.has(key)) cache.set(key, wallSamples(entry.glb, skip));
  return cache.get(key);
}

/** World position of an asset-frame point under a placement (DistrictBuild rotation.y = yaw, then scale, origin). */
export function placePoint(p: Placement, origin: readonly number[], q: readonly number[]): [number, number, number] {
  const sx = q[0] * p.scale[0],
    sz = q[2] * p.scale[2],
    c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  return [sx * c + sz * s + p.position[0] + origin[0], q[1] * p.scale[1] + p.position[1], -sx * s + sz * c + p.position[2] + origin[1]];
}

/** Offenders of one loaded level world (every drawn placement of every district). */
export async function auditWorld(level: string, world: SimWorld, minArea = 0.5): Promise<Offender[]> {
  const districts = world.systems.districts!,
    nav = districts.nav,
    reached = nav.flood(districts.playerStart);
  // Only faces next to floor the courier can reach from the level start count (back faces in sealed rock do not).
  const reachable = (x: number, z: number) =>
    [0, 0.5, -0.5].some(dx => [0, 0.5, -0.5].some(dz => reached[nav.index(x + dx, z + dz)] === 1));
  const out: Offender[] = [];
  // Render-only decor has no static collider of its own (decor made solid for a level keeps one).
  const ownerSets = new Map<object, Set<string>>();
  const owners = (d: (typeof districts.districts)[number]) => {
    if (!ownerSets.has(d)) ownerSets.set(d, new Set(d.decay.colliders.map(c => c.id.split('/')[0])));
    return ownerSets.get(d)!;
  };
  // Streamed levels (L9, L10) own static solids per resident terrain chunk: make the placement's chunks resident first.
  const chunks = world.systems.chunks;
  const placements = districts.districts.flatMap(d => d.decay.placements.map(p => ({ d, p })));
  if (chunks) placements.sort((a, b) => chunkOrder(a) - chunkOrder(b));
  function chunkOrder({ d, p }: (typeof placements)[number]): number {
    const c = chunks!.chunk(p.position[0] + d.origin[0], p.position[2] + d.origin[1]);
    return c ? c.origin[0] * 1e5 + c.origin[1] : -Infinity;
  }
  for (const { d, p } of placements) {
    const samples = await samplesFor(p.assetId);
    if (!samples?.length) continue;
    chunks?.update([p.position[0] + d.origin[0], p.position[2] + d.origin[1]], [0, 0]);
    let total = 0,
      free = 0,
      low = 0;
    const cells = new Map<string, number>();
    const min: [number, number, number] = [Infinity, Infinity, Infinity],
      max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const sample of samples) {
      const w = placePoint(p, d.origin, sample.p),
        area = sample.area * Math.abs(p.scale[0] * p.scale[1]);
      // A face cuts a standing body when it rises 0.6..1.35 m above the floor under it (lower parts are steps/curbs the
      // courier steps onto, `groundBelow` rise 0.6). The probe body stands on that floor (centre 0.7 m up, like hers).
      const ground = districts.groundBelow(w[0], w[2], w[1], 0),
        rise = w[1] - ground;
      if (rise < 0.6 || rise > 1.35 || (chunks && !chunks.resident(w[0], w[2]))) continue;
      if (sample.tall) total += area;
      if (!world.solids.clear({ x: w[0], y: ground + 0.7, z: w[2] }, probeRadius, undefined, false) || !reachable(w[0], w[2])) continue;
      if (!sample.tall) {
        low += area;
        continue;
      }
      free += area;
      const key = `${Math.floor(w[0])},${Math.floor(w[2])}`;
      cells.set(key, (cells.get(key) ?? 0) + area);
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], w[a]);
        max[a] = Math.max(max[a], w[a]);
      }
    }
    if (free < minArea && low < minArea * 4) continue;
    out.push({
      level,
      placement: p.id,
      assetId: p.assetId,
      kind: pushableProps[p.assetId] && !p.decor ? 'pushable' : p.decor && !owners(d).has(p.id) ? 'decor' : 'solid',
      freeArea: +free.toFixed(2),
      freeLowArea: +low.toFixed(2),
      share: total ? +(free / total).toFixed(3) : 0,
      min: min.map(v => +v.toFixed(2)) as Offender['min'],
      max: max.map(v => +v.toFixed(2)) as Offender['max'],
      position: [+(p.position[0] + d.origin[0]).toFixed(2), +p.position[1].toFixed(2), +(p.position[2] + d.origin[1]).toFixed(2)],
      spots: [...cells]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([key, area]) => {
          const [x, z] = key.split(',').map(Number);
          return { x: x + 0.5, z: z + 0.5, area: +area.toFixed(2) };
        }),
    });
  }
  return out.sort((a, b) => b.freeArea - a.freeArea);
}

/** Known wall offenders per level: placement id -> drawn free wall area (m²). New or grown entries fail the ratchet. */
export type WalkThroughBaseline = Record<string, Record<string, { assetId: string; freeArea: number }>>;
export const baselinePath = 'tests/fixtures/collision-audit/baseline.json';
/** The ratchet entries of one level: wall offenders (solid placements, at least `minArea` of free wall). */
export function baselineOf(offenders: readonly Offender[], minArea = 0.5): WalkThroughBaseline[string] {
  return Object.fromEntries(
    offenders
      .filter(o => o.kind === 'solid' && o.freeArea >= minArea)
      .sort((a, b) => (a.placement < b.placement ? -1 : 1))
      .map(o => [o.placement, { assetId: o.assetId, freeArea: o.freeArea }]),
  );
}

export async function auditLevel(level: LevelId, minArea = 0.5): Promise<Offender[]> {
  const world = await loadLevel(level, 1, undefined, 0, { quality: 'high' });
  try {
    return await auditWorld(level, world, minArea);
  } finally {
    world.dispose();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      levels: { type: 'string', default: 'L1,L2,L3,L4,L5,L6,L7,L8,L9,L10' },
      'min-area': { type: 'string', default: '0.5' },
      out: { type: 'string', default: 'test-results/collision-audit/report.json' },
      /** Re-record the ratchet baseline (tests/qa/invariants/walk-through.test.ts) for the audited levels. */
      'write-baseline': { type: 'boolean', default: false },
    },
  });
  const report: Record<string, Offender[]> = {};
  for (const level of values.levels.split(',') as LevelId[]) {
    const offenders = await auditLevel(level, Number(values['min-area']));
    report[level] = offenders;
    const solid = offenders.filter(o => o.kind === 'solid' && o.freeArea >= Number(values['min-area']));
    console.log(`${level}: ${solid.length} wall offenders; ${offenders.length - solid.length} decor/pushable/low-face entries`);
    for (const o of [...solid, ...offenders.filter(o => !solid.includes(o))].slice(0, 60))
      console.log(
        `  ${o.kind.padEnd(8)} ${o.assetId.padEnd(30)} ${o.placement.padEnd(36)} free ${o.freeArea.toFixed(1)} m² (${(o.share * 100).toFixed(0)}%) low ${o.freeLowArea.toFixed(1)} x ${o.min[0]}..${o.max[0]} z ${o.min[2]}..${o.max[2]}; at ${o.spots.map(s => `(${s.x},${s.z})`).join(' ')}`,
      );
  }
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, JSON.stringify(report, null, 1) + '\n');
  if (values['write-baseline']) {
    const previous: WalkThroughBaseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};
    for (const [level, offenders] of Object.entries(report)) previous[level] = baselineOf(offenders);
    writeFileSync(baselinePath, JSON.stringify(previous, null, 1) + '\n');
  }
}
