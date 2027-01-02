import { Group, Mesh } from 'three/webgpu';
import type { LevelView, LevelViewHost, StagedCourier } from '../levelView';
import { Sculpt } from '../props/Sculpt';
import { ahead } from '../FilmScene';

/** In the model of the cellar: the middle of the bar where it lies across the door, over the floor of the game. */
const lies = { x: -3, y: 1.06, z: -0.4 },
  halfM = 1.04,
  liftM = 0.17,
  /** Off the hooks and towards her. */
  awayM = 0.16,
  handsM = 0.27;
const smooth = (t: number) => t * t * (3 - 2 * t);
export const between = (from: number, to: number, t: number) => smooth(Math.min(1, Math.max(0, (t - from) / (to - from))));

const room = (host: LevelViewHost, assetId: string) => host.districts()?.world.districts[0].layout.placements.find(p => p.assetId === assetId);

/** Where the bar is when it is `out` of its hooks so far (0 lies, 1 free), and how she stands with both hands on it. */
export function barHands(host: LevelViewHost, assetId: string, out: number): (Required<Pick<StagedCourier, 'hold' | 'exchange' | 'facingYaw'>> & { line: ReturnType<typeof ahead> }) | undefined {
  const p = room(host, assetId);
  if (!p) return undefined;
  const cos = Math.cos(p.yaw),
    sin = Math.sin(p.yaw),
    at = (x: number, z: number) => ({ x: p.position[0] + x * cos + z * sin, z: p.position[2] - x * sin + z * cos });
  const { transform } = host.world.entities.get(1)!,
    stands = at(lies.x + 0.36, lies.z),
    hand = (side: number) => ({ ...at(lies.x + 0.067 + awayM * out, lies.z + side * handsM), y: lies.y + 0.088 + liftM * out });
  return {
    // Facing the door her left hand is towards the stairs of the model.
    hold: { left: hand(1), right: hand(-1) },
    exchange: { step: { x: stands.x - transform.x, z: stands.z - transform.z, weight: 1 } },
    facingYaw: p.yaw + Math.PI,
    line: ahead({ ...at(lies.x, lies.z), y: 0, yaw: p.yaw }, 0),
  };
}

/** The bar across the door of the cellar. `out`: how far it is lifted from its hooks (0 lies, 1 free); undefined: it is not there. */
export function cellarBar(host: LevelViewHost, assetId: string, out: () => number | undefined): LevelView {
  const p = room(host, assetId)!,
    object = new Group(),
    part = (sculpt: Sculpt, name: string) => {
      const mesh = new Mesh(sculpt.geometry(), host.materials!.fromVertexColors(name));
      mesh.castShadow = true;
      object.add(mesh);
      return mesh;
    };
  const wood = new Sculpt();
  wood.box('#c79060', [0, 0, 0], [0.09, 0.13, 2 * halfM]);
  for (const side of [-1, 1]) wood.box('#3b3a46', [0, 0, side * (halfM - 0.09)], [0.105, 0.145, 0.09]);
  const hooks = new Sculpt();
  for (const side of [-1, 1]) {
    const z = lies.z + side * 0.8;
    hooks.box('#3b3a46', [lies.x - 0.06, lies.y - 0.09, z], [0.24, 0.04, 0.08]);
    hooks.box('#3b3a46', [lies.x + 0.06, lies.y - 0.05, z], [0.025, 0.12, 0.08]);
  }
  const bar = part(wood, 'cellar-bar');
  part(hooks, 'cellar-bar');
  object.position.set(p.position[0], 0, p.position[2]);
  object.rotation.y = p.yaw;
  return {
    object,
    update() {
      const free = out();
      bar.visible = free !== undefined;
      bar.position.set(lies.x + awayM * (free ?? 0), lies.y + liftM * (free ?? 0), lies.z);
    },
    dispose() {
      object.traverse(o => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
    },
  };
}
