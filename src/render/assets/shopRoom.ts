import { Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { assetView } from '../../assets/viewTraits';

/**
 * A shop front that is drawn separately, with real glass and people behind it, needs the building behind it to be open. The
 * decay variant named by the asset's `openRoom` trait loses its solid front, side and lid between sill and eave, and the panes
 * of a glazed door kit are taken out of their frames. Everything outside that band (plinth, fascia, cornice, roof) stays.
 */
export function openShopRoom(id: string, decay: string | undefined, asset: Object3D): void {
  const view = assetView(id),
    room = view?.openRoom;
  asset.updateWorldMatrix(true, true);
  if (view?.openPanes) {
    const panes: Object3D[] = [];
    asset.traverse(node => {
      if (node instanceof Mesh && node.material.name === `pal_${view.openPanes}`) panes.push(node);
    });
    for (const pane of panes) pane.removeFromParent();
  }
  if (!room || decay !== room.decay) return;
  const roof = asset.getObjectByName('roof'),
    inverse = asset.matrixWorld.clone().invert();
  asset.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (let parent: Object3D | null = node; parent; parent = parent.parent) if (parent === roof) return;
    const matrix = inverse.clone().multiply(node.matrixWorld);
    const open = (at: Vector3) => {
      at.applyMatrix4(matrix);
      if (at.y < room.sill) return false;
      const inside = Math.abs(at.x) < room.front && Math.abs(at.z) < room.side;
      return inside || (at.y < room.eave && (at.x > room.front || at.z > room.side));
    };
    node.geometry = without(node.geometry, open);
  });
}

/** A copy of the geometry without the triangles whose centre `gone` accepts. */
function without(geometry: BufferGeometry, gone: (centre: Vector3) => boolean): BufferGeometry {
  const position = geometry.getAttribute('position'),
    index = geometry.index,
    count = index?.count ?? position.count,
    kept: number[] = [],
    centre = new Vector3(),
    corner = new Vector3();
  for (let i = 0; i < count; i += 3) {
    const ids = [0, 1, 2].map(k => index?.getX(i + k) ?? i + k);
    centre.set(0, 0, 0);
    for (const id of ids) centre.add(corner.fromBufferAttribute(position, id));
    if (!gone(centre.divideScalar(3))) kept.push(...ids);
  }
  const copy = geometry.clone();
  copy.setIndex(kept);
  return copy;
}
