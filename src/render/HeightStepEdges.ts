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
    const { walls, caps } = heightStepVertices(steps, underground, !!stone);
    for (const [vertices, token, glow] of [
      [walls, 'sidewalk', 0.025],
      // The retaining cap runs up both sides of each stepped lane. The
      // outdoor moonlight boost made four luminous sawteeth in the dark.
      [caps, stone ?? 'picketWhite', stone ? 0 : underground ? 0.047 : 0.3],
    ] as const) {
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
  coursed = false,
): { walls: number[]; caps: number[] } {
  const walls: number[] = [],
    caps: number[] = [];
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const s of steps) {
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
    if (coursed) {
      // The height survey already divides each exposed run into half-metre lengths.
      // Return the lip over the continuous backing wall at each mortar joint.
      const { halfJoint, rise, chamfer, lip, bed } = coping;
      const length = Math.hypot(bx - ax, bz - az);
      const trim = Math.min(halfJoint / length, 0.25);
      const point = (fraction: number, offset: number, y: number) => [
        ax + (bx - ax) * fraction + nx * offset,
        y,
        az + (bz - az) * fraction + nz * offset,
      ];
      const section = (t: number) => [
        point(t, lip, top - rise),
        point(t, lip, top - chamfer),
        point(t, lip - chamfer, top),
        point(t, -bed, top),
      ];
      const a = section(trim),
        b = section(1 - trim);
      for (let i = 1; i < a.length; i++) quad(caps, a[i - 1], b[i - 1], b[i], a[i]);
      continue;
    }
    // The full 32 cm outdoor cap covers almost half a narrow escalator.
    // Keep the outside lip fixed and return just 6 cm onto the metro steps.
    const inset = underground ? 0.06 : 0.28;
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
