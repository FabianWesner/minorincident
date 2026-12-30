import { Box3, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Object3D, type Scene } from 'three/webgpu';

const down = new Vector3(0, -1, 0);
const nothing = new Matrix4().makeScale(0, 0, 0);

/** The drawn border of a level can run through a lake. From above it is the rim of the map; from the street it is a second fence
 * out on the water, so it is left out there. */
export function borderOverWater(scene: Scene) {
  const hidden: { mesh: InstancedMesh; at: number; matrix: Matrix4 }[] = [];
  const border = scene.getObjectByName('slice-perimeter');
  const ground: Mesh[] = [];
  scene.traverse(o => {
    if (o instanceof Mesh && o.userData.scenery) ground.push(o);
  });
  // A baked lake is a flat slab in the denim blue.
  const isWater = (o?: Object3D) => o?.userData.scenery === 'water-surface' || /^pal_denim/.test(o?.name ?? '');
  if (border && ground.some(isWater)) {
    const boxes = ground.map(o => new Box3().setFromObject(o)),
      ray = new Raycaster(),
      at = new Vector3(),
      from = new Vector3();
    const wet = (x: number, z: number) => {
      const near: Object3D[] = ground.filter((_, i) => x >= boxes[i].min.x && x <= boxes[i].max.x && z >= boxes[i].min.z && z <= boxes[i].max.z);
      if (!near.some(isWater)) return false;
      ray.set(from.set(x, 30, z), down);
      return isWater(ray.intersectObjects(near, false)[0]?.object);
    };
    // On both sides: a border that only meets the water with its end stays whole.
    const over = () => [-0.04, 0.04].every(d => wet(at.x + d, at.z + d));
    border.traverse(mesh => {
      if (!(mesh instanceof InstancedMesh)) return;
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new Matrix4();
        mesh.getMatrixAt(i, matrix);
        at.setFromMatrixPosition(matrix.clone().premultiply(mesh.matrixWorld));
        if (over()) hidden.push({ mesh, at: i, matrix });
      }
    });
  }
  let street = false;
  return (now: boolean): void => {
    if (now === street) return;
    street = now;
    for (const { mesh, at, matrix } of hidden) {
      mesh.setMatrixAt(at, now ? nothing : matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
