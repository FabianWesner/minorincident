import { positionWorld, vec2 } from 'three/tsl';
import { PaletteMaterial } from '../../../render/PaletteMaterial';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

/** The packed scenery has solid panels. Cut only the opening of this instance, in all three LODs. */
export function opening(host: LevelViewHost, asset: string, centre: { x: number; z: number }, yaw: number,
  width: number, bottom: number, top: number, depth: number): LevelView {
  const offset = positionWorld.xz.sub(vec2(centre.x, centre.z)),
    c = Math.cos(yaw), s = Math.sin(yaw),
    outside = offset.dot(vec2(c, -s)).abs().greaterThan(width / 2)
      .or(offset.dot(vec2(s, c)).abs().greaterThan(depth / 2))
      .or(positionWorld.y.lessThan(bottom)).or(positionWorld.y.greaterThan(top));
  const copies = new Map<PaletteMaterial, PaletteMaterial>();
  const cut = (source: PaletteMaterial) => {
    let copy = copies.get(source);
    if (!copy) {
      copy = source.frozenCopy();
      copy.maskNode = outside;
      copies.set(source, copy);
    }
    return copy;
  };
  const seen = new WeakSet<object>();
  const scenery = () => {
    host.districts()?.eachPlacement(asset, (_, groups) => {
      for (const group of groups) {
        if (seen.has(group)) continue;
        seen.add(group);
        for (const { mesh } of group.contactSurfaces) {
          if (mesh.material instanceof PaletteMaterial) mesh.material = cut(mesh.material);
          else if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(m => m instanceof PaletteMaterial ? cut(m) : m);
        }
      }
    });
  };
  // Install the masks on resident batches before shader warm-up. Keep the
  // scenery hook for higher-detail batches streamed in during play.
  scenery();
  return {
    scenery,
    dispose() {
      for (const copy of copies.values()) copy.dispose();
    },
  };
}
