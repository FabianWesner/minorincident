import { Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';

/** Both shipped LODs merge the slide into the stock and grain meshes.
 * Isolate only the fore-end vertices on the detached, grip-centred courier clone.
 * Pickups and NPCs keep the original buffers and materials. */
export function shotgunPump(model: Object3D) {
  model.updateMatrixWorld(true);
  const point = new Vector3();
  const patches: { geometry: BufferGeometry; vertices: Map<number, number>; scale: number }[] = [];
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { index, attributes } = node.geometry;
    const vertices = new Map<number, number>();
    for (let j = 0; j < (index?.count ?? attributes.position.count); j++) {
      const i = index ? index.getX(j) : j;
      point.fromBufferAttribute(attributes.position, i).applyMatrix4(node.matrixWorld);
      if (point.x > 0.34 && point.x < 0.64 && point.y > 0 && point.y < 0.1) vertices.set(i, attributes.position.getX(i));
    }
    if (!vertices.size) return;
    node.geometry = node.geometry.clone();
    patches.push({ geometry: node.geometry, vertices, scale: node.matrixWorld.elements[0] });
  });
  let previous = 0;
  return {
    move(travel: number) {
      if (travel === previous) return;
      previous = travel;
      for (const { geometry, vertices, scale } of patches) {
        const pos = geometry.attributes.position;
        for (const [i, x] of vertices) pos.setX(i, x - travel / scale);
        pos.needsUpdate = true;
      }
    },
    dispose() {
      for (const { geometry } of patches) geometry.dispose();
    },
  };
}
