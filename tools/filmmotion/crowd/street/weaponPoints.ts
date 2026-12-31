import type { Mesh, Object3D } from 'three';
import type { Doll } from './meeting';

// Only the holder moves with the hand. All transforms below it belong to
// the rigid weapon and are identical from equip through the hit.
function* vertices(holder: Object3D) {
  const meshes: Mesh[] = [], v = holder.position.clone(), points: number[][] = [];
  holder.traverse(o => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  for (const mesh of meshes) {
    const p = mesh.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      for (let n: Object3D = mesh; n !== holder; n = n.parent!) v.multiply(n.scale).applyQuaternion(n.quaternion).add(n.position);
      points.push([v.z, v.y, -v.x]);
      if (points.length % 256 === 0) yield;
    }
  }
  return points;
}

const jobs = new WeakMap<Object3D, ReturnType<typeof vertices>>();
const ready = new WeakMap<Object3D, number[][]>();
const sockets = new WeakMap<Object3D, Object3D>();

export function heldWeapon(d: Doll) {
  if (!d.model || !d.figure.weapon) return;
  const root = d.model.root;
  let socket = sockets.get(root);
  if (!socket) {
    socket = root.getObjectByName('weaponSocketR');
    if (!socket) return;
    sockets.set(root, socket);
  }
  return socket.children.find(o => o.visible && o.name.startsWith('held_'));
}

/** One slice per picture. An early hit drains the same iterator immediately. */
export function weaponPoints(holder: Object3D, slice = false): number[][] | undefined {
  const saved = ready.get(holder);
  if (saved) return saved;
  const job = jobs.get(holder) ?? vertices(holder);
  do {
    const part = job.next();
    if (part.done) {
      jobs.delete(holder);
      ready.set(holder, part.value);
      return part.value;
    }
  } while (!slice);
  jobs.set(holder, job);
}

export function prepareWeapon(d: Doll) {
  const kind = d.figure.weapon?.kind;
  if (kind !== 'one' && kind !== 'two') return;
  const holder = heldWeapon(d);
  if (holder) weaponPoints(holder, true);
}
