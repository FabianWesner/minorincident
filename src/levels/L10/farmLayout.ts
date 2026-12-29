import type { DistrictLayout, Placement, Point } from '../../content/districts/types';
import { worldAssets } from '../../content/assets/worldDefinitions';
import destructionParts from '../../data/destructionParts.json' with { type: 'json' };
import { Rng } from '../../core/Rng';
import { cure } from './district';
import { apronWidthM, cureRoadLines, farmAccessWidthM, serviceWidthM, shoulderM } from './streets';
import { cureCrossingLines } from './crossingStories';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';

/** Farm chapter paths: road and direct objective bearing both retain full-speed mown lanes. */
export const farmLanes: Point[][] = [
  ...cure.regions.slice(0, 2).map(r => r.route),
  [
    [547, 0],
    [707, 25],
  ],
  [
    [724, 26],
    [751, 21],
    [755, -12],
    [784, -10],
    [800, -10],
    [812, 23],
  ],
];
export function farmLaneDistance(x: number, z: number): number {
  let nearest = Infinity;
  for (const line of farmLanes)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      nearest = Math.min(nearest, dHypot(x - a[0] - dx * t, z - a[1] - dz * t));
    }
  return nearest;
}
function piece(id: string, assetId: string, x: number, z: number, yaw = 0): Placement {
  const d = worldAssets[assetId].dimensions,
    c = Math.abs(dCos(yaw)),
    s = Math.abs(dSin(yaw));
  const hx = (d.x * c + d.z * s) / 2,
    hz = (d.x * s + d.z * c) / 2;
  return {
    id,
    assetId,
    position: [x, 0, z],
    yaw,
    scale: [1, 1, 1],
    minTier: 0,
    maxTier: 6,
    decor: true,
    allowRoad: false,
    lightGroup: 'decor',
    visualAabb: { min: [x - hx, 0, z - hz], max: [x + hx, d.y, z + hz] },
  };
}
const overlaps = (a: Placement, b: Placement, pad: number) =>
  a.visualAabb.min[0] < b.visualAabb.max[0] + pad &&
  a.visualAabb.max[0] > b.visualAabb.min[0] - pad &&
  a.visualAabb.min[2] < b.visualAabb.max[2] + pad &&
  a.visualAabb.max[2] > b.visualAabb.min[2] - pad;

// No identical procession: one ruined farm, a broken paddock, a workshop, and scattered carcasses.
const farmScenes: [number, number, string[]][] = [
  [578, -24, ['bld.farm-barn-ruin', 'prop.farm-scarecrow', 'prop.farm-carcass']],
  [670, 48, ['bld.farm-house-ruin', 'prop.farm-carcass', 'prop.picket-fence']],
  [735, -37, ['bld.farm-barn-ruin', 'prop.crates', 'prop.farm-scarecrow']],
  [752, 47, ['prop.farm-carcass', 'prop.picket-fence', 'prop.farm-scarecrow']],
  [783, -39, ['bld.farm-house-ruin', 'prop.farm-carcass', 'prop.crates']],
  [792, 55, ['bld.farm-barn-ruin', 'prop.picket-fence', 'prop.farm-carcass']],
];

/** Deterministic crop blocks and varied farm remnants. Every story composition survives low quality. */
export function cureFarmDecor(placements: readonly Placement[]): Placement[] {
  const out: Placement[] = [],
    rng = new Rng(1029, 'L10-dead-farm');
  // The farm occupies a short section of the multi-kilometre district. Visit
  // only occupied X buckets, retaining the original exact footprint test.
  const occupied = new Map<number, Placement[]>(),
    cell = 16;
  for (const p of placements)
    for (let x = Math.floor(p.visualAabb.min[0] / cell); x <= Math.floor(p.visualAabb.max[0] / cell); x++) {
      const row = occupied.get(x) ?? [];
      row.push(p);
      occupied.set(x, row);
    }
  const blocked = (p: Placement, pad: number, tall = false): boolean => {
    for (let x = Math.floor((p.visualAabb.min[0] - pad) / cell); x <= Math.floor((p.visualAabb.max[0] + pad) / cell); x++) {
      if (occupied.get(x)?.some(q => (!tall || q.visualAabb.max[1] > 0.8) && overlaps(p, q, pad))) return true;
    }
    return false;
  };
  // A ten metre tile has no collider. Whole tiles clear all mown lanes, story anchors, and existing building plots.
  for (let x = 555; x < 800; x += 10)
    for (let z = -68; z < 125; z += 10) {
      const distance = farmLaneDistance(x, z);
      if (distance < 8 || distance > 80 || rng.next() < 0.08) continue;
      const p = piece(`decor-cure-corn-${x}-${z}`, 'veg.corn-block', x, z, rng.next() < 0.5 ? 0 : Math.PI);
      if (blocked(p, 0.5, true)) continue;
      if (Object.values(cure.anchors).some(a => dHypot(x - a[0], z - a[1]) < 12)) continue;
      out.push(p);
    }
  for (const [i, [x, z, assets]] of farmScenes.entries())
    for (const [j, asset] of assets.entries()) {
      let p = piece(
        `decor-cure-farm-${i}-${j}`,
        asset,
        x + (j ? rng.next() * 6 + 6 : 0),
        z + (j ? rng.next() * 5 - 2 : 0),
        rng.next() * 2 - 1,
      );
      const fits = (candidate: Placement) =>
        farmLaneDistance(candidate.position[0], candidate.position[2]) >= 12 &&
        !blocked(candidate, 0.5) &&
        !out.some(q => q.assetId !== 'veg.corn-block' && overlaps(candidate, q, 0.3));
      if (!fits(p) && asset.startsWith('bld.')) {
        for (const [dx, dz] of [
          [-12, 14],
          [10, -16],
          [-22, -14],
          [18, 12],
          [0, -30],
          [0, 30],
        ]) {
          const candidate = piece(p.id, asset, x + dx, z + dz, p.yaw);
          if (fits(candidate)) {
            p = candidate;
            break;
          }
        }
      }
      if (!fits(p)) continue;
      if (asset.startsWith('bld.farm-') && i > 0 && i % 2 === 0) p.decay = 'burned';
      // Roofed ruins retain a clear central doorway through both gable ends.
      for (let k = out.length - 1; k >= 0; k--) if (out[k].assetId === 'veg.corn-block' && overlaps(p, out[k], 0.4)) out.splice(k, 1);
      out.push(p);
    }
  // A scarecrow punctuates every few blocks, never evenly spaced in a row.
  let serial = 0;
  for (const tile of [...out].filter(p => p.assetId === 'veg.corn-block'))
    if (rng.next() < 0.09) {
      out.push(
        piece(
          `decor-cure-farm-field-${serial++}`,
          rng.next() < 0.65 ? 'prop.farm-scarecrow' : 'prop.farm-carcass',
          tile.position[0] + rng.next() * 4 - 2,
          tile.position[2] + rng.next() * 4 - 2,
          rng.next() * Math.PI * 2,
        ),
      );
    }
  for (const [i, asset] of ['prop.farm-tractor', 'prop.farm-combine', 'prop.farm-irrigator'].entries()) {
    const tiles = out
      .filter(p => p.assetId === 'veg.corn-block')
      .sort((a, b) => Math.abs(a.position[0] - [650, 775, 784][i]) - Math.abs(b.position[0] - [650, 775, 784][i]));
    for (const tile of tiles) {
      const p = piece(`decor-cure-farm-machine-${i}`, asset, tile.position[0], tile.position[2], rng.next() * 0.5 - 0.25);
      if (asset === 'prop.farm-combine') p.decay = 'burned';
      if (
        farmLaneDistance(p.position[0], p.position[2]) < 17 ||
        blocked(p, 0.5) ||
        out.some(q => q.assetId !== 'veg.corn-block' && overlaps(p, q, 0.5))
      )
        continue;
      for (let k = out.length - 1; k >= 0; k--) if (out[k].assetId === 'veg.corn-block' && overlaps(p, out[k], 0.3)) out.splice(k, 1);
      out.push(p);
      break;
    }
  }
  return out;
}

/** Render-only southern field detail for the off-road farm approach shown in the PO's QA capture. */
export function cureSouthernFieldDecor(occupied: readonly Placement[]): Placement[] {
  const out: Placement[] = [];
  for (const [i, [asset, x, z]] of (
    [
      ['prop.farm-tractor', 742, -100],
      ['prop.farm-scarecrow', 739, -97],
      ['prop.picket-fence', 740, -107],
    ] as const
  ).entries()) {
    const remnant = piece(`decor-cure-south-approach-${i}`, asset, x, z, i === 0 ? -0.35 : 0);
    if (!occupied.some(p => overlaps(remnant, p, 0.5))) out.push(remnant);
  }
  // The QA approach bends through the south field at (740,-94); the wider
  // field rows leave a bare wedge there, so continue the crop edge behind it.
  for (let x = 736; x <= 756; x += 14)
    for (const z of [-88, -112]) {
      const crop = piece(`decor-cure-south-approach-corn-${x}-${z}`, 'veg.corn-block', x, z, x % 2 ? 0 : Math.PI);
      if (occupied.some(p => overlaps(crop, p, 0.5)) || out.some(p => overlaps(crop, p, 0.5))) continue;
      out.push(crop);
    }
  for (let x = 736; x <= 795; x += 30)
    for (const z of [-145, -125, -105]) {
      const crop = piece(`decor-cure-south-corn-${x}-${z}`, 'veg.corn-block', x, z, (x / 30) % 2 ? 0 : Math.PI);
      if (occupied.some(p => overlaps(crop, p, 0.5)) || out.some(p => overlaps(crop, p, 0.5))) continue;
      out.push(crop);
    }
  for (const [i, [asset, x, z]] of (
    [
      ['prop.farm-carcass', 739, -122],
      ['prop.farm-scarecrow', 776, -122],
      ['prop.crates', 784, -122],
    ] as const
  ).entries()) {
    const remnant = piece(`decor-cure-south-remnant-${i}`, asset, x, z);
    if (!occupied.some(p => overlaps(remnant, p, 0.5)) && !out.some(p => overlaps(remnant, p, 0.5))) out.push(remnant);
  }
  return out;
}

/** Thin, broken crop strips on the two later stretches called out by the route review. */
export function cureRoadsideFarmDecor(occupied: readonly Placement[]): Placement[] {
  const out: Placement[] = [];
  let station = 0;
  const lines = [
    // The worn shortcut from the crater to the hospital crosses the last field.
    [[1316, 74], [1364, 56]] as Point[],
    ...cure.regions.map(r => r.route),
    ...cureCrossingLines.map(r => r.line),
    [cure.anchors['cure-corridor'], cure.anchors['corridor-breach'], cure.anchors['cure-complex']],
  ];
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = dHypot(dx, dz);
      for (let along = 10; along < length; along += 14) {
        const x = a[0] + (dx * along) / length,
          z = a[1] + (dz * along) / length;
        if (!((x >= 809 && x <= 890) || (x >= 1192 && x <= 1389))) continue;
        const side = Math.floor((station + along) / 56) % 2 ? -1 : 1;
        for (const [lateral, direction] of [10, 14, 18, 22].flatMap(offset => [
          [offset, side],
          [offset, -side],
        ])) {
          const crop = piece(
            `decor-cure-route-corn-${Math.round(station + along)}`,
            'veg.corn-block',
            x - (dz / length) * direction * lateral,
            z + (dx / length) * direction * lateral,
            dx > 0 ? 0 : Math.PI,
          );
          if (occupied.some(p => p.visualAabb.max[1] > 0.8 && overlaps(crop, p, 0.5)) || out.some(p => overlaps(crop, p, 0.5))) continue;
          out.push(crop);
          if (out.filter(p => p.assetId === 'veg.corn-block').length % 6 === 0)
            out.push(piece(`${crop.id}-scarecrow`, 'prop.farm-scarecrow', crop.position[0], crop.position[2]));
          break;
        }
      }
      station += length;
    }
  return out;
}

/** Remove crop tiles whose rendered footprint reaches any authored road or
 * walking crossing. The tile is ~11 m wide, so a center-only lane clearance
 * lets the field edge cover asphalt and its markings. */
export function clearFarmFromRoads(placements: readonly Placement[]): Placement[] {
  const lines = [...cureRoadLines, ...cureCrossingLines.map(r => r.line)];
  const fieldMarginM = 0.45;
  const clear = (p: Placement, scale?: number) => {
    const [x, , z] = p.position;
    const { min, max } = p.visualAabb;
    const factor = scale ?? 1;
    const x0 = x + (min[0] - x) * factor,
      x1 = x + (max[0] - x) * factor,
      z0 = z + (min[2] - z) * factor,
      z1 = z + (max[2] - z) * factor;
    return lines.every(line =>
      line.slice(1).every((b, i) => {
        const a = line[i];
        const inside = (q: Point) => q[0] >= x0 && q[0] <= x1 && q[1] >= z0 && q[1] <= z1;
        const orient = (u: Point, v: Point, w: Point) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
        const corners: Point[] = [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ];
        const intersects = (u: Point, v: Point, c: Point, d: Point) =>
          orient(u, v, c) * orient(u, v, d) <= 1e-8 && orient(c, d, u) * orient(c, d, v) <= 1e-8;
        if (inside(a) || inside(b) || corners.some((c, j) => intersects(a, b, c, corners[(j + 1) % 4]))) return false;
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          len2 = dx * dx + dz * dz || 1;
        const pointDistance = (q: Point) => {
          const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / len2));
          return dHypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dz);
        };
        const boxDistance = (q: Point) => dHypot(Math.max(x0 - q[0], 0, q[0] - x1), Math.max(z0 - q[1], 0, q[1] - z1));
        const half = line === cureCrossingLines[5].line ? farmAccessWidthM / 2 :
          line === cureCrossingLines[6].line || line === cureCrossingLines[7].line ? apronWidthM / 2 : serviceWidthM / 2 + shoulderM;
        return Math.min(boxDistance(a), boxDistance(b), ...corners.map(pointDistance)) >= (scale ? half + fieldMarginM : 3.01);
      }),
    );
  };
  // A scarecrow stands in its field: it goes with the crop block it belongs to (decor-cure-route-corn-<n>-scarecrow).
  const dropped = new Set(placements.filter(p => p.assetId === 'veg.corn-block' && !clear(p)).map(p => p.id));
  // Preserve fire centres and the authored concealment bounds. Only trim the drawn footprint beside paving.
  const fit = (p: Placement): Placement => {
    if (p.assetId !== 'veg.corn-block' || clear(p, 1)) return p;
    for (let tenths = 9; tenths > 0; tenths--) {
      const scale = tenths / 10;
      if (clear(p, scale)) return { ...p, scale: [scale, 1, scale] };
    }
    return p;
  };
  return placements
    .filter(p => !dropped.has(p.id) && !(p.assetId === 'prop.farm-scarecrow' && dropped.has(p.id.replace(/-scarecrow$/, ''))))
    .map(fit);
}

/** Clear the later vignette pavement, retaining landmarks and moving displaced field details into surviving crops. */
export function clearFarmFromSurfaces(placements: readonly Placement[], surfaces: DistrictLayout['surfaces']): Placement[] {
  const bounds = surfaces.map(s => ({
    minX: Math.min(...s.polygon.map(p => p[0])),
    maxX: Math.max(...s.polygon.map(p => p[0])),
    minZ: Math.min(...s.polygon.map(p => p[1])),
    maxZ: Math.max(...s.polygon.map(p => p[1])),
  }));
  const onPavement = (p: Placement) =>
    bounds.some(
      b => p.visualAabb.min[0] < b.maxX && p.visualAabb.max[0] > b.minX && p.visualAabb.min[2] < b.maxZ && p.visualAabb.max[2] > b.minZ,
    );
  const out = placements.filter(p => p.assetId !== 'veg.corn-block' || !onPavement(p));
  const crops = out.filter(p => p.assetId === 'veg.corn-block');
  for (const [i, p] of out.entries())
    if (p.id.startsWith('decor-cure-farm-field-') && onPavement(p)) {
      let moved = false;
      for (const tile of [...crops].sort(
        (a, b) =>
          dHypot(a.position[0] - p.position[0], a.position[2] - p.position[2]) -
          dHypot(b.position[0] - p.position[0], b.position[2] - p.position[2]),
      )) {
        const dx = tile.position[0] - p.position[0],
          dz = tile.position[2] - p.position[2];
        const candidate: Placement = {
          ...p,
          position: [tile.position[0], p.position[1], tile.position[2]],
          visualAabb: {
            min: [p.visualAabb.min[0] + dx, p.visualAabb.min[1], p.visualAabb.min[2] + dz],
            max: [p.visualAabb.max[0] + dx, p.visualAabb.max[1], p.visualAabb.max[2] + dz],
          },
        };
        if (onPavement(candidate) || out.some(q => q.id !== p.id && q.assetId !== 'veg.corn-block' && overlaps(candidate, q, 0.3)))
          continue;
        out[i] = candidate;
        moved = true;
        break;
      }
      if (!moved) throw new Error(`Cannot clear farm detail ${p.id} from the evacuation road`);
    }
  return out;
}

/** L10-only copy: leave the source layouts and the L1–L5 asset palette intact. */
export function applyFarmLandscape(layout: DistrictLayout): void {
  // Re-preparing an assembled layout replaces our generated solids instead of doubling them.
  layout.colliders = layout.colliders.filter(c => !c.id.includes('/farm-wood-') && !c.id.endsWith('/farm-chassis'));
  for (const p of layout.placements)
    if ((p.id.startsWith('decor-cure-farm-') || p.id.startsWith('l10-find-farm-')) && p.assetId.startsWith('bld.farm-')) {
      const pieces = destructionParts[p.assetId as keyof typeof destructionParts];
      const walls = pieces.filter(part => part.role === 'structure' && 'min' in part && 'max' in part);
      const c = dCos(p.yaw),
        s = dSin(p.yaw);
      for (const [i, wall] of walls.entries()) {
        if (!('min' in wall) || !('max' in wall)) continue;
        const cx = ((wall.min[0] + wall.max[0]) / 2) * p.scale[0],
          cz = ((wall.min[2] + wall.max[2]) / 2) * p.scale[2];
        const hx = ((wall.max[0] - wall.min[0]) * Math.abs(p.scale[0])) / 2,
          hz = ((wall.max[2] - wall.min[2]) * Math.abs(p.scale[2])) / 2;
        const x = p.position[0] + cx * c + cz * s,
          z = p.position[2] - cx * s + cz * c;
        const ex = Math.abs(c) * hx + Math.abs(s) * hz,
          ez = Math.abs(s) * hx + Math.abs(c) * hz;
        const minY = p.position[1] + wall.min[1] * p.scale[1],
          maxY = p.position[1] + wall.max[1] * p.scale[1];
        layout.colliders.push({
          id: `${p.id}/farm-wood-${i}`,
          minTier: 0,
          maxTier: 6,
          aabb: {
            min: [x - ex, minY, z - ez],
            max: [x + ex, maxY, z + ez],
            navFootprint: { x, z, halfX: hx, halfZ: hz, yaw: p.yaw },
          },
        });
      }
    }
  for (const p of layout.placements)
    if (['prop.farm-tractor', 'prop.farm-combine'].includes(p.assetId)) {
      const hx = p.assetId === 'prop.farm-tractor' ? 1.9 : 2.7,
        hz = 0.95,
        c = Math.abs(dCos(p.yaw)),
        s = Math.abs(dSin(p.yaw));
      layout.colliders.push({
        id: `${p.id}/farm-chassis`,
        minTier: 0,
        maxTier: 6,
        aabb: {
          min: [p.position[0] - hx * c - hz * s, 0, p.position[2] - hx * s - hz * c],
          max: [p.position[0] + hx * c + hz * s, 2, p.position[2] + hx * s + hz * c],
          navFootprint: { x: p.position[0], z: p.position[2], halfX: hx, halfZ: hz, yaw: p.yaw },
        },
      });
    }
  layout.placements = layout.placements.map((p, i) => {
    if (!['prop.tree', 'prop.street-tree', 'prop.street-tree-blossom'].includes(p.assetId)) return p;
    const d = worldAssets['prop.tree.dead'].dimensions;
    return {
      ...p,
      assetId: 'prop.tree.dead',
      decay: i % 3 ? undefined : 'burned',
      scale: [1, 1, 1],
      visualAabb: {
        min: [p.position[0] - d.x / 2, p.position[1], p.position[2] - d.z / 2],
        max: [p.position[0] + d.x / 2, p.position[1] + d.y, p.position[2] + d.z / 2],
      },
    };
  });
}
