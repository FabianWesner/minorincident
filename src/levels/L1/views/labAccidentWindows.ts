import type { Vec2 } from '../../../core/maths';
import { Mesh, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu';
import type { LabAccidentTargets } from './labAccident';
import type { DistrictWorld } from '../../../sim/world/DistrictWorld';

/** The clinic annex ships static-batched: all its glowing windows are one `window-light` mesh inside the instanced group
 * `inst:bld.clinic-annex` (one group per LOD). Individual `window_*` nodes do not survive batching, so the whole facade
 * flickers: that mesh gets a private basic material (vertex colours x intensity) the first time the flicker starts, and
 * the blast turns it dark (blown windows). Other buildings keep their shared window material. */
const GLOW = 3.5;
export type DisplayWindow = Pick<LabAccidentTargets, 'windowLight' | 'windowFire' | 'windowGlass'>;
export function labAccidentTargets(
  scene: Object3D,
  shake: (strength: number) => void,
  camera?: (x: number, z: number, weight: number) => void,
  display?: DisplayWindow,
): LabAccidentTargets & { prewarmWindows(): () => void; dispose(): void } {
  const meshes = new Set<Mesh>();
  const lit = new MeshBasicNodeMaterial({ vertexColors: true });
  const fire = new MeshBasicNodeMaterial({ color: 0xff7a22 });
  const broken = new MeshBasicNodeMaterial({ color: 0x15110e });
  let current: MeshBasicNodeMaterial = lit,
    polls = 0,
    disposed = false;
  const bind = (): void => {
    if (disposed) return;
    scene.traverse(node => {
      if (!node.name.startsWith('inst:bld.clinic-annex')) return;
      node.traverse(child => {
        if (child instanceof Mesh && child.name === 'window-light' && !meshes.has(child)) meshes.add(child);
      });
    });
  };
  const use = (material: MeshBasicNodeMaterial): void => {
    if (disposed) return;
    // LOD swaps create new batches: rebind about twice a second while the accident drives the windows.
    if (!meshes.size || polls++ % 30 === 0) bind();
    current = material;
    for (const m of meshes) if (m.material !== material) m.material = material;
  };
  return {
    /** Load-time pipeline warm-up (100 ms hitch at the first flicker otherwise): tiny copies of the window mesh with the
     * flicker/fire/broken materials join the pre-render pass; the returned callback removes them again. */
    prewarmWindows() {
      if (disposed) return () => {};
      bind();
      const added: Mesh[] = [];
      // Every LOD group's window mesh: their geometry layouts differ (hero/near/far batches), so warming only the first left
      // the others to build during play (a restore past the accident drew the blown windows on all three tiers cold).
      for (const source of meshes) {
        // Clone the real (instanced/batched) window mesh so the warmed programs match exactly what the flicker draws.
        for (const material of [lit, fire, broken]) {
          const m = source.clone() as Mesh;
          // three keys an instanced draw's node graph by the object's uuid: a clone with its own uuid warmed a graph the
          // real window mesh never uses. The temporary copy takes the source's uuid so the real mesh finds the warmed graph.
          m.uuid = source.uuid;
          m.material = material;
          m.frustumCulled = false;
          source.parent?.add(m);
          added.push(m);
        }
      }
      return () => {
        for (const m of added) m.removeFromParent();
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      meshes.clear();
      lit.dispose();
      fire.dispose();
      broken.dispose();
    },
    shake,
    camera,
    windowLight(intensity) {
      display?.windowLight?.(intensity);
      use(lit);
      lit.color.setScalar(GLOW * intensity);
    },
    windowFire(intensity) {
      display?.windowFire?.(intensity);
      use(fire);
      fire.color.setRGB(1, 0.48, 0.13).multiplyScalar(2.2 * Math.max(0.1, intensity));
    },
    windowGlass(state, amount) {
      display?.windowGlass?.(state, amount);
      if (state === 'shatter') use(broken);
      else if (current === lit) lit.color.setScalar(GLOW * 2);
    },
  };
}
/** Anchor lookup in world metres over all loaded districts. */
export function anchorLookup(world: { districts: DistrictWorld | null }): (name: string) => Vec2 | undefined {
  return name => {
    for (const d of world.districts?.districts ?? []) {
      const a = d.layout.anchors[name];
      if (a) return { x: a.position[0] + d.origin[0], z: a.position[2] + d.origin[1] };
    }
    return undefined;
  };
}
