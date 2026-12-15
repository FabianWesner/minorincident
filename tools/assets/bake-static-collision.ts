import { writeGeneratedTable } from './write-generated-table';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import sources from '../../assets/collision/catalogue.json' with { type: 'json' };
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { staticCollision } from '../../src/content/assets/staticCollision';
import { assetIO } from './io';
import { applyOpenings, collisionAssets, collisionOpenings, hollowInteriors, shellBakes } from './building-collision';
import { gridBoxes, rasterizePolygon, slabGrid } from './collision-raster';
import type { Aabb } from '../../src/content/districts/types';

/** Compound boxes from connected GLB geometry intersecting the body-height slab.
 * Welding positions reconnects palette/UV seams. Roofs, floors, lights and signs
 * above the survivor never turn the open space beneath them into a blocker. */
export async function bakeStaticCollision(path: string): Promise<Aabb[]> {
  return (await bakeSlab(path, {})).boxes;
}

/** Wall-shell bake (collision-raster.ts) of a rebuilt building: hollow walls, open doorways, broad raised floors as supports. */
export async function bakeShellCollision(
  path: string,
  skipNodes: readonly string[] = [],
  hollow = false,
  openings: readonly Aabb[] = [],
): Promise<{ boxes: Aabb[]; supports: Aabb[] }> {
  return bakeSlab(path, { shell: true, skipNodes, hollow, openings });
}

async function bakeSlab(
  path: string,
  options: { shell?: boolean; skipNodes?: readonly string[]; hollow?: boolean; openings?: readonly Aabb[] },
): Promise<{ boxes: Aabb[]; supports: Aabb[] }> {
  const io = await assetIO(),
    doc = await io.read(path),
    boxes: Aabb[] = [];
  const shellPolygons: number[][][] = [];
  const point = new Vector3();
  let authoredShell: Aabb[] | undefined;
  // This asset deliberately authors an enterable shell. Connected decorative masonry
  // otherwise produces a single AABB across both bay apertures. Sizes are Blender XYZ;
  // the delivered GLB uses Y-up, so swap authored width/height before transforming.
  if (path.includes('bld.fire-station') || path.includes('kit.guard-tower')) {
    const shell = doc
      .getRoot()
      .listNodes()
      .filter(node => node.getName().startsWith('col:') && node.getExtras().collider === 'cuboid');
    if (!shell.length) throw new Error(`${path}: missing authored collision shell`);
    authoredShell = shell.map(node => {
      const size = node.getExtras().size as number[],
        matrix = new Matrix4().fromArray(node.getWorldMatrix());
      const box: Aabb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const x of [-size[0] / 2, size[0] / 2])
        for (const y of [-size[2] / 2, size[2] / 2])
          for (const z of [-size[1] / 2, size[1] / 2]) {
            point.set(x, y, z).applyMatrix4(matrix);
            for (let axis = 0; axis < 3; axis++) {
              box.min[axis] = Math.min(box.min[axis], point.getComponent(axis));
              box.max[axis] = Math.max(box.max[axis], point.getComponent(axis));
            }
          }
      return { min: box.min.map(v => +v.toFixed(4)) as Aabb['min'], max: box.max.map(v => +v.toFixed(4)) as Aabb['max'] };
    });
  }
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    // The cutaway `roof` group of an enterable kit (roofed_shell.py) also carries its closed exterior wall and panes. Those
    // are visual only (they lift with the roof when the courier steps in), so they never become a collision blocker.
    let underRoof = false;
    for (let parent = node.getParentNode(); parent; parent = parent.getParentNode()) if (parent.getName() === 'roof') underRoof = true;
    if (underRoof) continue;
    // Shell bakes skip animated nodes (doors open in play), like the walk-through audit.
    if (options.skipNodes?.length) {
      let animated = false;
      for (let n: typeof node | null = node; n; n = n.getParentNode()) if (options.skipNodes.includes(n.getName())) animated = true;
      if (animated) continue;
    }
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    // Merge connected geometry across materials in the same delivered node.
    const vertices: number[][] = [],
      triangles: number[][] = [],
      welded = new Map<string, number>();
    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');
      if (!positions) continue;
      const lookup: number[] = [];
      for (let i = 0; i < positions.getCount(); i++) {
        const value: number[] = [];
        positions.getElement(i, value);
        point.fromArray(value).applyMatrix4(matrix);
        const p = point.toArray(),
          key = p.map(v => Math.round(v * 10000)).join(',');
        let index = welded.get(key);
        if (index === undefined) {
          index = vertices.length;
          welded.set(key, index);
          vertices.push(p);
        }
        lookup.push(index);
      }
      const indices = primitive.getIndices();
      for (let i = 0; i < (indices?.getCount() ?? lookup.length); i += 3)
        triangles.push([0, 1, 2].map(j => lookup[indices ? indices.getScalar(i + j) : i + j]));
    }
    if (options.shell)
      for (const t of triangles) {
        const polygon = clipToSlab(t.map(i => vertices[i]));
        if (polygon.length) shellPolygons.push(polygon);
      }
    else appendComponentBounds(vertices, triangles, boxes);
  }
  if (options.shell) {
    const grid = slabGrid(shellPolygons);
    for (const polygon of shellPolygons) rasterizePolygon(grid, polygon);
    return gridBoxes(grid, bodySlab, { hollow: options.hollow, openings: options.openings });
  }
  return { boxes: mergeCollisionBoxes(boxes, authoredShell), supports: [] };
}

/** The body-height slab every bake keeps: above the 0.18 m apron/kerb, up to the survivor's 1.65 m head height. */
export const bodySlab = [0.18, 1.65] as const;

/** Clip a polygon (world points) to the body-height slab. */
export function clipToSlab(points: number[][]): number[][] {
  let polygon = points;
  for (const [height, above] of [
    [bodySlab[0], true],
    [bodySlab[1], false],
  ] as const) {
    const clipped: number[][] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i],
        b = polygon[(i + 1) % polygon.length],
        inside = above ? a[1] >= height : a[1] <= height,
        next = above ? b[1] >= height : b[1] <= height;
      if (inside) clipped.push(a);
      if (inside !== next) {
        const t = (height - a[1]) / (b[1] - a[1]);
        clipped.push(a.map((v, j) => v + (b[j] - v) * t));
      }
    }
    polygon = clipped;
  }
  return polygon;
}

function appendComponentBounds(vertices: number[][], triangles: number[][], boxes: Aabb[]): void {
  const parents = vertices.map((_, i) => i);
  const root = (i: number): number => {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  };
  for (const t of triangles) {
    parents[root(t[1])] = root(t[0]);
    parents[root(t[2])] = root(t[0]);
  }
  const components = new Map<number, Aabb>();
  for (const triangle of triangles) {
    const polygon = clipToSlab(triangle.map(i => vertices[i]));
    if (!polygon.length) continue;
    const id = root(triangle[0]),
      box = components.get(id) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const p of polygon)
      for (let axis = 0; axis < 3; axis++) {
        box.min[axis] = Math.min(box.min[axis], p[axis]);
        box.max[axis] = Math.max(box.max[axis], p[axis]);
      }
    components.set(id, box);
  }
  for (const box of components.values()) {
    // Thin decal faces are decoration. Solid walls/posts have volume in X/Z.
    if (box.max[0] - box.min[0] < 0.025 || box.max[2] - box.min[2] < 0.025 || box.max[1] - box.min[1] < 0.025) continue;
    boxes.push({ min: box.min.map(v => +v.toFixed(4)) as Aabb['min'], max: box.max.map(v => +v.toFixed(4)) as Aabb['max'] });
  }
}

function mergeCollisionBoxes(boxes: Aabb[], authoredShell?: Aabb[]): Aabb[] {
  const ground = boxes.filter(box => box.max[1] < 0.45);
  if (authoredShell) return ground.filter(box => (box.max[0] - box.min[0]) * (box.max[2] - box.min[2]) >= 0.15).concat(authoredShell);
  for (let i = boxes.length - 1; i >= 0; i--) if (boxes[i].max[1] < 0.45) boxes.splice(i, 1);
  // Coalesce neighboring trim/bricks/leaves only when their union stays rectangular.
  // Separate canopy legs remain separate; an L-shaped wall cannot fill a forecourt.
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        if ([0, 1, 2].some(axis => a.max[axis] + 0.035 < b.min[axis] || b.max[axis] + 0.035 < a.min[axis])) continue;
        const min = a.min.map((v, axis) => Math.min(v, b.min[axis])) as Aabb['min'],
          max = a.max.map((v, axis) => Math.max(v, b.max[axis])) as Aabb['max'];
        const area = (max[0] - min[0]) * (max[2] - min[2]);
        const size = (box: Aabb) => (box.max[0] - box.min[0]) * (box.max[2] - box.min[2]);
        const intersection =
          Math.max(0, Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0])) *
          Math.max(0, Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]));
        if (area > (size(a) + size(b) - intersection) * 1.1 + 0.001) continue;
        boxes[i] = { min, max };
        boxes.splice(j--, 1);
        changed = true;
      }
    if (!changed) break;
  }
  // Retain broad paving/steps; leaves, trim and feet inside solid footprints
  // are neither walkable supports nor thousands of tiny Rapier contacts.
  const supports = ground.filter(
    a =>
      (a.max[0] - a.min[0]) * (a.max[2] - a.min[2]) >= 0.15 &&
      !boxes.some(b => b.min[0] <= a.min[0] && b.max[0] >= a.max[0] && b.min[2] <= a.min[2] && b.max[2] >= a.max[2]),
  );
  // Remove contained component boxes (windows/trim in wall bodies).
  return supports.concat(
    boxes.filter(
      (box, i) =>
        !boxes.some(
          (other, j) =>
            j !== i &&
            other.min.every((v, a) => v <= box.min[a]) &&
            other.max.every((v, a) => v >= box.max[a]) &&
            (j < i || other.min.some((v, a) => v < box.min[a]) || other.max.some((v, a) => v > box.max[a])),
        ),
    ),
  );
}


export async function writeStaticCollision(ids: readonly string[] = [], check = false): Promise<void> {
  const assets: Record<string, { source: string; hash: string; boxes: Aabb[]; supports?: Aabb[] }> = ids.length ? { ...staticCollision } : {};
  for (const [id, source] of Object.entries(sources.static)) {
    if (ids.length && !ids.includes(id)) continue;
    const def = manifest.find(entry => entry.id === (collisionAssets[id] ?? id));
    if (!def) throw new Error('Missing static asset ' + id);
    const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
    let supports: Aabb[] = [];
    let boxes: Aabb[];
    if (shellBakes.has(id)) {
      if (source !== def.glb) throw new Error(`${id}: shell bakes read the render model ${def.glb}, catalogue has ${source}`);
      ({ boxes, supports } = await bakeShellCollision(
        source,
        // Animated doors stay solid where drawn closed: no shell-baked building is entered through one (doorways gameplay
        // needs are authored openings).
        [],
        hollowInteriors.has(id),
        (collisionOpenings[id] ?? []).map(o => o.box),
      ));
    } else boxes = await bakeStaticCollision(source);
    // Keep the closed boom arm; elevated wire rails stay decorative. Open placements remove only this arm at runtime.
    if (def.id === 'kit.army-checkpoint')
      boxes = boxes.filter(box => box.min[1] < 1.0 || (box.min[0] < -5.9 && box.max[0] > -6.1 && box.min[2] < -1 && box.max[2] > 1));
    // The cellar is an enterable interior: only its floor is baked. The layout authors its walls, shelves and stair (layouts/D-FAIR/layout.py).
    if (def.id === 'int.basement-cellar') boxes = boxes.filter(box => box.max[1] < 0.45);
    // Doorways gameplay walks through stay open even where the drawn model shows them closed (building-collision.ts).
    boxes = applyOpenings(id, boxes);
    assets[id] = supports.length ? { source, hash, boxes, supports } : { source, hash, boxes };
  }
  await writeGeneratedTable(
    'src/content/assets/staticCollision.ts',
    '// Generated by tools/assets/bake-static-collision.ts; do not edit.',
    "import type { Aabb } from '../districts/types';",
    'Record<string, { source: string; hash: string; boxes: Aabb[]; supports?: Aabb[] }>',
    'export const staticCollision: Record<string, { source: string; hash: string; boxes: Aabb[]; supports?: Aabb[] }>',
    assets,
    false,
    check,
  );
}

if (process.argv[1]?.endsWith('bake-static-collision.ts'))
  await writeStaticCollision(
    process.argv.slice(2).filter(id => id !== '--check'),
    process.argv.includes('--check'),
  );
