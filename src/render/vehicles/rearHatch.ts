import { BufferGeometry, Float32BufferAttribute, Group, Mesh, type Object3D } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Materials } from '../Materials';
import { doorOpening, type LeafState } from '../vehicleLeaf';

/** The tail of a transport people board over its rear, in the model's frame: the door's outline from the step up (x, y) and half its width. */
const tails: Readonly<Record<string, { line: readonly (readonly [number, number])[]; half: number }>> = {
  // Over the bumper to the edge of the roof, just outside the plates.
  'veh.military-apc': {
    line: [
      [-2.69, 1],
      [-2.8, 1.25],
      [-2.8, 1.45],
      [-2.57, 2.02],
    ],
    half: 0.52,
  },
};
/** How far a leaf turns out (rad): behind it the way over the step is free. */
const wide = 1.95;

/** Both sides of a strip along `line` from z `from` to `to`, moved by `x`. */
function strip(line: readonly (readonly [number, number])[], from: number, to: number, x: number): BufferGeometry {
  const corners: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1],
      [bx, by] = line[i],
      a = [ax + x, ay, from],
      b = [bx + x, by, from],
      c = [bx + x, by, to],
      d = [ax + x, ay, to];
    corners.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The rear door of a transport whose model has it only as part of the hull: two leaves before a dark opening, there while people get in or out. */
class RearHatch extends Group {
  private readonly leaves: Mesh[];
  constructor({ line, half }: (typeof tails)[string], materials: Materials) {
    super();
    const hinge = line[1][0];
    this.name = 'rear-hatch';
    this.add(new Mesh(strip(line, -half, half, 0), materials.get('uiDark')));
    this.leaves = [1, -1].map(side => {
      const leaf = new Mesh(strip(line, 0, -side * half, -hinge), materials.get('oliveLight'));
      leaf.position.set(hinge - 0.02, 0, side * half);
      this.add(leaf);
      return leaf;
    });
  }
  /** `k`: 0 shut, 1 wide open. */
  pose(k: number): void {
    this.visible = k > 0;
    this.leaves.forEach((leaf, i) => (leaf.rotation.y = (i ? -1 : 1) * wide * k));
  }
}

/** The rear doors of all transports that need one, each on whichever model of its vehicle is drawn; the first time it opens. */
export class RearHatches {
  private readonly states = new Map<number, LeafState>();
  private readonly made = new WeakMap<Object3D, RearHatch>();
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
  ) {}
  pose(id: number, model: Object3D, alpha: number): void {
    const tail = tails[model.userData.assetId as string];
    if (!tail) return;
    const k = doorOpening(this.world, id, alpha, this.states);
    let hatch = this.made.get(model);
    if (!hatch && k > 0) {
      this.made.set(model, (hatch = new RearHatch(tail, this.materials)));
      model.add(hatch);
    }
    hatch?.pose(k);
  }
}
