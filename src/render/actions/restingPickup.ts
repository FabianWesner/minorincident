/** Orient a weapon pickup on its broad side and place its lowest point on the ground. */
import { Box3, Group, Vector3, type Object3D } from 'three/webgpu';

export function restingPickup(source: Object3D): Group {
  const rest = new Group();
  rest.name = 'pickup-rest';
  rest.add(source.clone(true));
  const bounds = new Box3().setFromObject(rest, true),
    size = bounds.getSize(new Vector3());
  if (size.z <= size.x && size.z <= size.y) rest.rotation.x = Math.PI / 2;
  else if (size.x <= size.y) rest.rotation.z = Math.PI / 2;
  bounds.setFromObject(rest, true);
  rest.position.set(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y, -(bounds.min.z + bounds.max.z) / 2);
  return rest;
}
