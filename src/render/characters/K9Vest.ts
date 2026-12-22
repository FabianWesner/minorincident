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
  [0.228, 0.221, 0.214, 0.211, 0.213, 0.216, 0.222, 0.217, 0.219, 0.224, 0.225, 0.225, 0.233],
  [0.226, 0.224, 0.217, 0.21, 0.206, 0.206, 0.211, 0.212, 0.218, 0.224, 0.224, 0.224, 0.232],
  [0.223, 0.225, 0.221, 0.21, 0.198, 0.192, 0.194, 0.201, 0.212, 0.219, 0.217, 0.22, 0.232],
  [0.219, 0.223, 0.22, 0.208, 0.194, 0.185, 0.185, 0.193, 0.204, 0.21, 0.212, 0.218, 0.231],
  [0.215, 0.218, 0.216, 0.206, 0.195, 0.189, 0.19, 0.198, 0.209, 0.217, 0.218, 0.222, 0.232],
  [0.214, 0.215, 0.212, 0.206, 0.201, 0.198, 0.201, 0.206, 0.216, 0.223, 0.224, 0.225, 0.233],
  [0.218, 0.217, 0.215, 0.212, 0.211, 0.207, 0.208, 0.21, 0.218, 0.224, 0.226, 0.226, 0.233],
  [0.225, 0.225, 0.223, 0.218, 0.215, 0.211, 0.211, 0.212, 0.218, 0.224, 0.226, 0.226, 0.233],
  [0.233, 0.233, 0.23, 0.223, 0.218, 0.213, 0.213, 0.213, 0.218, 0.225, 0.226, 0.226, 0.233],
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
  // Hard seams between the face and its rim.
  const hard = geometry.toNonIndexed();
  geometry.dispose();
  hard.computeVertexNormals();
  return hard;
}
/** Block letters as strokes [left, bottom, width, height] on a five-high grid. */
const strokes: Record<string, readonly (readonly [number, number, number, number])[]> = {
  P: [
    [0, 0, 1, 5],
    [1, 4, 2, 1],
    [1, 2, 2, 1],
    [2, 3, 1, 1],
  ],
  O: [
    [0, 0, 1, 5],
    [2, 0, 1, 5],
    [1, 4, 1, 1],
    [1, 0, 1, 1],
  ],
  L: [
    [0, 0, 1, 5],
    [1, 0, 2, 1],
  ],
  I: [[0, 0, 1, 5]],
  C: [
    [0, 0, 1, 5],
    [1, 4, 2, 1],
    [1, 0, 2, 1],
  ],
  E: [
    [0, 0, 1, 5],
    [1, 4, 2, 1],
    [1, 2, 1, 1],
    [1, 0, 2, 1],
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
  const straps = [-0.125, 0.085],
    web = 0.021;
  add('navy', sheet([-0.15, 0.11], [-0.72, 0.72], [6, 8], 0.012, 0.026));
  for (const side of [-1, 1]) add('navySeam', sheet([-0.142, 0.102], [side * 0.68 - 0.022, side * 0.68 + 0.022], [6, 1], 0.015, 0.006));
  for (const x of straps) {
    add('uiDark', sheet([x - web, x + web], [-Math.PI, Math.PI], [1, 30], 0.016, 0.034));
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
  const crest = coat(-0.02, 0, 0).y;
  add(
    'uiDark',
    new TubeGeometry(
      new CatmullRomCurve3(
        [
          [-0.085, 0.008],
          [-0.068, 0.046],
          [-0.02, 0.06],
          [0.028, 0.046],
          [0.045, 0.008],
        ].map(([x, y]) => new Vector3(x, crest + y, 0)),
      ),
      12,
      0.011,
      6,
    ),
  );
  const patch = [-0.088, 0.048] as const,
    low = 1.58,
    high = 1.12;
  for (const side of [-1, 1]) {
    const span = (from: number, to: number) => (side > 0 ? [from, to] : [-to, -from]) as [number, number];
    add('navySeam', sheet([patch[0], patch[1]], span(high, low), [4, 3], 0.026, 0.034));
    add('uiDark', sheet([patch[0] + 0.006, patch[1] - 0.006], span(high + 0.03, low - 0.03), [4, 3], 0.029, 0.004));
    const unit = 0.0053,
      rise = 0.036;
    let cursor = -10.5;
    for (const letter of 'POLICE') {
      for (const [left, bottom, width, height] of strokes[letter]) {
        const a = (cursor + left) * unit * side - 0.02,
          b = (cursor + left + width) * unit * side - 0.02;
        const foot = 1.44 - bottom * rise;
        add('picketWhite', sheet([Math.min(a, b), Math.max(a, b)], span(foot - height * rise, foot), [1, 1], 0.032, 0));
      }
      cursor += (letter === 'I' ? 1 : 3) + 1;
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
