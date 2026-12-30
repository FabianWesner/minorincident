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
  if (border && ground.some(o => o.userData.scenery === 'water-surface')) {
    const boxes = ground.map(o => new Box3().setFromObject(o)),
      ray = new Raycaster(),
      at = new Vector3();
    const wet = () => {
      const near: Object3D[] = ground.filter((_, i) => at.x >= boxes[i].min.x && at.x <= boxes[i].max.x && at.z >= boxes[i].min.z && at.z <= boxes[i].max.z);
      if (!near.some(o => o.userData.scenery === 'water-surface')) return false;
      ray.set(at.setY(30), down);
      return ray.intersectObjects(near, false)[0]?.object.userData.scenery === 'water-surface';
    };
    border.traverse(mesh => {
      if (!(mesh instanceof InstancedMesh)) return;
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new Matrix4();
        mesh.getMatrixAt(i, matrix);
        if (at.setFromMatrixPosition(matrix.clone().premultiply(mesh.matrixWorld)) && wet()) hidden.push({ mesh, at: i, matrix });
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
