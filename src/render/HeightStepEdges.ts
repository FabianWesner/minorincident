import { BufferGeometry, Float32BufferAttribute, Group, Mesh, DoubleSide } from 'three/webgpu';
import type { HeightStep } from '../sim/world/HeightSteps';
import type { Materials } from './Materials';
import type { PaletteToken } from '../data/palette';

const coping = { halfJoint: 0.008, rise: 0.044, chamfer: 0.02, lip: 0.038, bed: 0.156 };

/** Continuous retaining faces with pale stone caps. Two merged batches, same on both
 * quality tiers; the narrow local moon bounce survives the night grade without extra lights. */
export class HeightStepEdges extends Group {
  private readonly geometries: BufferGeometry[] = [];
  constructor(steps: readonly HeightStep[], materials: Materials, underground = false, stone?: PaletteToken) {
    super();
    this.name = 'walkable-height-step-edges';
    const { walls, caps } = heightStepVertices(steps, underground);
    for (const [vertices, token, glow] of [
      [walls, 'sidewalk', 0.025],
      // The retaining cap runs up both sides of each stepped lane. The
      // outdoor moonlight boost made four luminous sawteeth in the dark.
      [caps, stone ?? (underground ? 'picketWhite' : 'sidewalk'), underground ? 0.047 : 0],
    ] as const) {
      if (!vertices.length) continue;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
      geometry.computeVertexNormals();
      this.geometries.push(geometry);
      const mesh = new Mesh(geometry, materials.world(token, glow, false, DoubleSide).seeThrough());
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      this.add(mesh);
    }
  }
  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.clear();
  }
}

/** Shared authored geometry lets the QA scanner inspect the same triangles the game draws. */
export function heightStepVertices(
  steps: readonly HeightStep[],
  underground = false,
): { walls: number[]; caps: number[] } {
  const walls: number[] = [],
    caps: number[] = [];
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  // A placement's /geometry-N boxes are raster samples of an already drawn
  // model. Capping their internal boundaries builds a second, jagged kerb.
  const exposed = steps.filter(s => !/\/geometry-\d+$/.test(s.source));
  const joins = new Map<string, HeightStep[]>();
  const key = (s: HeightStep, p: HeightStep['a']) => [p[0], p[1], s.upper].map(n => n.toFixed(4)).join(',');
  for (const s of exposed) for (const end of [s.a, s.b]) {
    const k = key(s, end);
    if (!joins.has(k)) joins.set(k, []);
    joins.get(k)!.push(s);
  }
  for (const s of exposed) {
    const [ax, az] = s.a,
      [bx, bz] = s.b,
      [nx, nz] = s.outward;
    const top = s.upper + 0.025,
      bottom = s.lower - 0.15; // Overlap the backdrop at -0.12 m; no floating seam.
    quad(
      walls,
      [ax + nx * 0.006, bottom, az + nz * 0.006],
      [bx + nx * 0.006, bottom, bz + nz * 0.006],
      [bx + nx * 0.006, top, bz + nz * 0.006],
      [ax + nx * 0.006, top, az + nz * 0.006],
    );
    if (!underground) {
      // The height survey already divides each exposed run into half-metre lengths.
      // Return the lip over the continuous backing wall at each mortar joint.
      const { halfJoint, rise, chamfer, lip, bed } = coping;
      const length = Math.hypot(bx - ax, bz - az);
      const trim = Math.min(halfJoint / length, 0.25);
      const section = (end: HeightStep['a'], t: number) => {
        // At a right angle both runs use the same diagonal, from the lip
        // through to the inside of the bed. Straight joints keep their gap.
        const corner = joins.get(key(s, end))!.find(({ outward: [x, z] }) => Math.abs(nx * x + nz * z) < 1e-5);
        const point = (offset: number, y: number) =>
          corner
            ? [end[0] + (nx + corner.outward[0]) * offset, y, end[1] + (nz + corner.outward[1]) * offset]
            : [ax + (bx - ax) * t + nx * offset, y, az + (bz - az) * t + nz * offset];
        return [point(lip, top - rise), point(lip, top - chamfer), point(lip - chamfer, top), point(-bed, top)];
      };
      const a = section(s.a, trim),
        b = section(s.b, 1 - trim);
      for (let i = 1; i < a.length; i++) quad(caps, a[i - 1], b[i - 1], b[i], a[i]);
      continue;
    }
    // Keep the outside lip fixed and return just 6 cm onto the metro steps.
    const inset = 0.06;
    quad(
      caps,
      [ax + nx * 0.04, top, az + nz * 0.04],
      [bx + nx * 0.04, top, bz + nz * 0.04],
      [bx - nx * inset, top, bz - nz * inset],
      [ax - nx * inset, top, az - nz * inset],
    );
  }
  return { walls, caps };
}
