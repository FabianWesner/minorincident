import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  TubeGeometry,
  Vector3,
  type Material,
} from 'three/webgpu';
import { palette, type PaletteToken } from '../../data/palette';
import { staticBatch } from '../assets/staticBatch';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Materials } from '../Materials';
import type { CrowdPosePalette } from './CrowdPosePalette';
import { assetView } from '../../assets/viewTraits';

/** The infected dog's trunk, tape-measured over its fur: radius in metres about the body joint. One row per 4 cm from
 * `rump` forward, one column per 15 degrees from the spine down to the belly. Measure again when the dog's sculpt changes. */
const rump = -0.2,
  spacing = 0.04;
const girth = [
  [0.221, 0.218, 0.214, 0.211, 0.212, 0.216, 0.223, 0.218, 0.219, 0.225, 0.225, 0.225, 0.233],
  [0.221, 0.221, 0.215, 0.21, 0.208, 0.208, 0.212, 0.212, 0.218, 0.224, 0.224, 0.224, 0.232],
  [0.218, 0.222, 0.218, 0.21, 0.203, 0.196, 0.196, 0.202, 0.213, 0.219, 0.217, 0.22, 0.232],
  [0.213, 0.221, 0.22, 0.21, 0.2, 0.189, 0.187, 0.194, 0.204, 0.21, 0.212, 0.219, 0.232],
  [0.208, 0.216, 0.217, 0.209, 0.2, 0.192, 0.192, 0.201, 0.212, 0.219, 0.221, 0.227, 0.237],
  [0.206, 0.211, 0.213, 0.209, 0.205, 0.2, 0.203, 0.214, 0.232, 0.254, 0.268, 0.278, 0.272],
  [0.213, 0.215, 0.216, 0.213, 0.211, 0.207, 0.211, 0.221, 0.233, 0.254, 0.268, 0.278, 0.272],
  [0.226, 0.225, 0.223, 0.218, 0.214, 0.211, 0.214, 0.224, 0.236, 0.254, 0.268, 0.278, 0.272],
  [0.241, 0.234, 0.229, 0.223, 0.218, 0.213, 0.216, 0.226, 0.24, 0.254, 0.268, 0.278, 0.272],
];
/** A point of the coat, `lift` metres above the fur. `around` runs from the spine (0) down either flank to the belly (±PI). */
function coat(x: number, around: number, lift: number): Vector3 {
  const row = Math.min(Math.max((x - rump) / spacing, 0), girth.length - 1.001),
    column = Math.min((Math.abs(around) / Math.PI) * (girth[0].length - 1), girth[0].length - 1.001);
  const i = Math.floor(row),
    j = Math.floor(column),
    u = row - i,
    v = column - j;
  const near = girth[i][j] * (1 - v) + girth[i][j + 1] * v,
    far = girth[i + 1][j] * (1 - v) + girth[i + 1][j + 1] * v;
  const radius = near * (1 - u) + far * u + lift;
  return new Vector3(x, radius * Math.cos(around), radius * Math.sin(around));
}
/** A strip of webbing or plate that follows the coat, with a sewn-down edge unless it is only a print (`thick` 0). */
function sheet(
  x: readonly [number, number],
  around: readonly [number, number],
  cells: readonly [number, number],
  lift: number,
  thick: number,
) {
  const position: number[] = [],
    index: number[] = [],
    [nx, na] = cells;
  // The outermost ring drops to the fur.
  const edge = thick ? 1 : 0;
  for (let i = -edge; i <= nx + edge; i++)
    for (let j = -edge; j <= na + edge; j++) {
      const rim = i < 0 || j < 0 || i > nx || j > na;
      const u = Math.min(Math.max(i / nx, 0), 1),
        v = Math.min(Math.max(j / na, 0), 1);
      position.push(...coat(x[0] + (x[1] - x[0]) * u, around[0] + (around[1] - around[0]) * v, rim ? lift - thick : lift).toArray());
      if (i < nx + edge && j < na + edge) {
        const a = (i + edge) * (na + 1 + 2 * edge) + j + edge,
          b = a + na + 1 + 2 * edge;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  // Shared normals round the padded edge and leave no facets on the face.
  geometry.computeVertexNormals();
  return geometry;
}
/** Sewn letters as strokes [left, bottom, width, height] on a seven-high grid, with the round ones cut at the corners. */
const strokes: Record<string, readonly (readonly [number, number, number, number])[]> = {
  P: [
    [0, 0, 1, 7],
    [1, 6, 2.4, 1],
    [1, 3, 2.4, 1],
    [3, 3.6, 1, 2.8],
  ],
  O: [
    [0, 0.8, 1, 5.4],
    [3, 0.8, 1, 5.4],
    [0.6, 6, 2.8, 1],
    [0.6, 0, 2.8, 1],
  ],
  L: [
    [0, 0, 1, 7],
    [1, 0, 2.6, 1],
  ],
  I: [[0, 0, 1, 7]],
  C: [
    [0, 0.8, 1, 5.4],
    [0.6, 6, 3, 1],
    [0.6, 0, 3, 1],
  ],
  E: [
    [0, 0, 1, 7],
    [1, 6, 2.7, 1],
    [1, 3, 2, 1],
    [1, 0, 2.7, 1],
  ],
};
/** The police harness of the story K9, tailored to the infected dog and hung from its body joint: back plate with a grab
 * handle and two radio pucks, two girth straps with buckles, and a name patch on each flank. */
export function k9VestModel(materials?: Materials): Group {
  const parts = new Group(),
    swatches = new Map<PaletteToken, MeshBasicNodeMaterial>();
  const add = (token: PaletteToken, geometry: BufferGeometry): Mesh => {
    let material = swatches.get(token);
    if (!material) {
      material = new MeshBasicNodeMaterial({ color: palette[token] });
      material.name = 'pal_' + token;
      swatches.set(token, material);
    }
    const mesh = new Mesh(geometry, material);
    parts.add(mesh);
    return mesh;
  };
  const straps = [-0.135, 0.046],
    web = 0.021;
  add('navy', sheet([-0.16, 0.071], [-0.72, 0.72], [4, 8], 0.012, 0.026));
  for (const side of [-1, 1]) add('navySeam', sheet([-0.152, 0.063], [side * 0.68 - 0.022, side * 0.68 + 0.022], [4, 1], 0.015, 0.006));
  for (const x of straps) {
    add('uiDark', sheet([x - web, x + web], [-Math.PI, Math.PI], [1, 24], 0.016, 0.034));
    for (const side of [-1, 1]) {
      add('navySeam', sheet([x - web - 0.004, x + web + 0.004], [side * 0.86 - 0.035, side * 0.86 + 0.035], [1, 1], 0.024, 0.012));
      add('silver', sheet([x - web - 0.009, x + web + 0.009], [side * 1.85 - 0.12, side * 1.85 + 0.12], [1, 2], 0.027, 0.018));
      add('uiDark', sheet([x - web + 0.004, x + web - 0.004], [side * 1.83 - 0.04, side * 1.83 + 0.04], [1, 1], 0.03, 0));
    }
    // Radio pucks on the spine.
    const top = coat(x, 0, 0.018).y;
    for (const [token, radius, height, rise] of [
      ['uiDark', 0.036, 0.024, 0.01],
      ['navySeam', 0.027, 0.008, 0.026],
    ] as const) {
      const puck = add(token, new CylinderGeometry(radius * 0.92, radius, height, 12));
      puck.position.set(x, top + rise, 0);
    }
  }
  const crest = coat(-0.04, 0, 0).y;
  add(
    'uiDark',
    new TubeGeometry(
      new CatmullRomCurve3(
        [
          [-0.098, 0.008],
          [-0.082, 0.044],
          [-0.04, 0.058],
          [0.002, 0.044],
          [0.018, 0.008],
        ].map(([x, y]) => new Vector3(x, crest + y, 0)),
      ),
      9,
      0.011,
      5,
    ),
  );
  /** A row of stitches from one point of the coat to another. */
  const stitch = (from: readonly [number, number], to: readonly [number, number], count: number, lift: number) => {
    const along = Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]);
    for (let i = 0; i < count; i++) {
      const at = (i + 0.5) / count,
        x = from[0] + (to[0] - from[0]) * at,
        around = from[1] + (to[1] - from[1]) * at,
        long = along ? (Math.abs(to[0] - from[0]) / count) * 0.3 : 0.0013,
        wide = along ? 0.006 : (Math.abs(to[1] - from[1]) / count) * 0.3;
      add('silver', sheet([x - long, x + long], [around - wide, around + wide], [1, 1], lift, 0));
    }
  };
  // The name patch is sewn onto both straps.
  const patch = [straps[0] + web - 0.012, straps[1] - web + 0.012] as const,
    low = 1.58,
    high = 1.14;
  for (const side of [-1, 1]) {
    const span = (from: number, to: number) => (side > 0 ? [from, to] : [-to, -from]) as [number, number];
    add('uiDark', sheet([patch[0], patch[1]], span(high, low), [4, 3], 0.026, 0.034));
    add('leather', sheet([patch[0] + 0.004, patch[1] - 0.004], span(high + 0.02, low - 0.02), [4, 2], 0.028, 0));
    add('uiDark', sheet([patch[0] + 0.012, patch[1] - 0.012], span(high + 0.06, low - 0.06), [4, 2], 0.03, 0));
    for (const edge of [high + 0.04, low - 0.04]) stitch([patch[0] + 0.008, side * edge], [patch[1] - 0.008, side * edge], 12, 0.031);
    for (const x of straps)
      for (const edge of [-1, 1]) stitch([x + edge * (web - 0.005), side * 0.93], [x + edge * (web - 0.005), side * 1.13], 4, 0.0185);
    const unit = 0.0042,
      rise = 0.0225,
      centre = (patch[0] + patch[1]) / 2;
    let cursor = -13;
    for (const letter of 'POLICE') {
      for (const [left, bottom, width, height] of strokes[letter]) {
        const a = (cursor + left) * unit * side + centre,
          b = (cursor + left + width) * unit * side + centre;
        const foot = 1.36 + rise * (3.5 - bottom);
        add('picketWhite', sheet([Math.min(a, b), Math.max(a, b)], span(foot - height * rise, foot), [1, 1], 0.033, 0));
      }
      cursor += (letter === 'I' ? 1 : 4) + 1;
    }
  }
  const model = staticBatch(parts, true, materials);
  parts.traverse(node => {
    if (node instanceof Mesh) node.geometry.dispose();
  });
  swatches.forEach(material => material.dispose());
  return model;
}

/** One story K9, with its vest driven by the same displayed body bone and pose
 * as the skinned crowd. Instancing retains the crowd's draw/layout contract. */
export class K9Vest extends Group {
  private readonly meshes: InstancedMesh[] = [];
  private readonly joint = new Matrix4();
  private readonly transform = new Matrix4();
  private owner = 0;
  init(materials?: Materials): void {
    const model = k9VestModel(materials);
    model.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const mesh = new InstancedMesh(node.geometry, node.material, 1);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.name = 'k9-vest';
      this.meshes.push(mesh);
      this.add(mesh);
    });
  }
  begin(world: SimWorld): void {
    const e = world.entities.get(this.owner);
    // The settled dog leaves the animated figure list; retain its last vest
    // pose with its corpse, and clear it on a checkpoint or level rebuild.
    const retained = !!e?.corpse && !e.hidden && !!assetView(e.infected?.variant)?.k9Vest;
    for (const mesh of this.meshes) mesh.count = retained ? 1 : 0;
  }
  place(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: readonly [number, number], instance: Matrix4): void {
    if (!assetView(e.infected?.variant)?.k9Vest) return;
    const part = poses.clip.parts.indexOf('body');
    if (part < 0) throw new Error('The K9 requires the skinned dog body joint');
    poses.part(frame, blend[0], blend[1], part, this.joint);
    this.transform.multiplyMatrices(instance, this.joint);
    this.owner = e.id;
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(0, this.transform);
      mesh.count = 1;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose(): void {
    const materials = new Set<Material>();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    }
    materials.forEach(material => material.dispose());
    this.meshes.length = 0;
    this.clear();
  }
}
