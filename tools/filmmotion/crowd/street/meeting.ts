// Final contact uses the drawn clothes and the model in the hand. Body X is
// the inertia centre, often behind the face and several ticks behind a step.
import type { Mesh, Object3D, SkinnedMesh } from 'three';
import type { Figure } from '../../core/figure';
import { qmul, qrot } from '../../core/math';
import { B } from '../../core/skeleton';
import { isLoad } from '../../core/carried';

export type Cloth = { rest: ArrayLike<number>; index: ArrayLike<number>; bone: ArrayLike<number>; weight: ArrayLike<number> };
export type ContactModel = { cloth: Cloth[]; edge?: number[][] };
export type Doll = { figure: Figure; model?: { meshes: Mesh[]; root: Object3D }; contactModel?: ContactModel };

// Copies of a stock share geometry, rest coordinates and joint order.
// A lost limb replaces geometry even on a mesh already used for contact.
const known = new WeakMap<Mesh['geometry'], { rig: Figure['s']; cloth: Cloth }>(), edges = new WeakMap<Object3D, number[][]>();
export type Dressing = Pick<Doll, 'model' | 'contactModel'> & { figure: Pick<Figure, 's'> };
export function clothOf(d: Dressing) {
  if (d.contactModel) return d.contactModel.cloth;
  if (!d.model) return;
  const f = d.figure, cloth: Cloth[] = [];
  for (const m of d.model.meshes as SkinnedMesh[]) {
    if (!m.isSkinnedMesh || isLoad(m.name) || !m.userData.rest) continue;
    const saved = known.get(m.geometry);
    let c = saved?.rig === f.s && saved.cloth.rest === m.userData.rest ? saved.cloth : undefined;
    if (!c) {
      const { skinIndex, skinWeight } = m.geometry.attributes, joints = m.skeleton.bones.map(b => f.s.joints.indexOf(b.name));
      const bone = new Uint16Array(4 * skinIndex.count), weight = new Float32Array(bone.length);
      for (let k = 0; k < bone.length; k++) {
        bone[k] = joints[skinIndex.getComponent(k >> 2, k % 4)];
        weight[k] = skinWeight.getComponent(k >> 2, k % 4);
      }
      c = { rest: m.userData.rest, index: m.geometry.index?.array ?? [], bone, weight };
      known.set(m.geometry, { rig: f.s, cloth: c });
    }
    cloth.push(c);
  }
  return cloth;
}
export function model(d: Doll): ContactModel | undefined {
  if (d.contactModel) return d.contactModel;
  const f = d.figure, cloth = clothOf(d);
  if (!cloth || !d.model) return;
  const holder = f.weapon && d.model.root.getObjectByName('weaponSocketR')?.children.find(o => o.visible && o.name.startsWith('held_'));
  if (!holder) return { cloth };
  let local = edges.get(holder);
  if (!local) {
    const points: number[][] = [], v = holder.position.clone();
    holder.traverse(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) {
        v.fromBufferAttribute(p, k);
        for (let n: Object3D = o; n !== holder; n = n.parent!) v.multiply(n.scale).applyQuaternion(n.quaternion).add(n.position);
        points.push([v.z, v.y, -v.x]);
      }
    });
    edges.set(holder, local = points);
  }
  // Same transform as Figure.onWeapon, shared by every vertex of this strike.
  const hand = f.skin.place[f.s.joints.indexOf('handR')], q = f.drawn.subarray(36, 40);
  const turn = qmul([0, 0, 0, 1], q, f.inHand.turn);
  const at = qrot([0, 0, 0], q, f.inHand.at);
  const scale = f.weapon!.scale * f.sheet.tool;
  const edge = local.map(p => {
    const v = [p[0] * scale, p[1] * scale, p[2] * scale];
    qrot(v, turn, v);
    for (let i = 0; i < 3; i++) v[i] = hand[i] + at[i] + v[i];
    return v;
  });
  return { cloth, edge };
}

/** Rebuild joint transforms from the local rotations sent by the worker.
 * Only needed for the two participants, once on the tick of contact. */
export function joints(f: Figure, into?: { place: number[][]; turn: number[][] }) {
  const { local, hip } = f.skin, { bind, parents, joints } = f.s;
  const place = into?.place ?? bind.map(() => [0, 0, 0]), turn = into?.turn ?? bind.map(() => [0, 0, 0, 1]);
  const q = [0, 0, 0, 1];
  for (let j = 0; j < parents.length; j++) {
    const up = parents[j];
    if (up < 0) continue;
    for (let k = 0; k < 4; k++) q[k] = local[4*j+k];
    qmul(turn[j], turn[up], q);
    if (joints[j] === 'hip') { for (let k = 0; k < 3; k++) place[j][k] = hip[k]; }
    else {
      for (let c = 0; c < 3; c++) place[j][c] = bind[j][c] - bind[up][c];
      qrot(place[j], turn[up], place[j]);
      for (let c = 0; c < 3; c++) place[j][c] += place[up][c];
    }
  }
  return { place, turn };
}
/** The worker sends the inertia centres too. They can lag a bending
 * target substantially. Reconstruct the centre of its visible joint. */
export function drawnSurface(f: Figure, b: number, sn: number, cs: number, clearance: number) {
  const { place, turn } = joints(f), j = f.s.joints.indexOf(b === B.head ? 'neck' : b === B.belly ? 'torso' : b === B.chest ? 'chest' : 'shinL');
  const r = f.s.radius[b], c = qrot([0, 0, 0], turn[j], f.s.com[b]);
  const dy = b === B.head ? -r * 0.62 : b === B.shin[0] ? f.s.shin * 0.36 : 0;
  return [place[j][0] + c[0] - sn * (r + clearance), place[j][1] + c[1] + dy, place[j][2] + c[2] - cs * (r + clearance)];
}
export function pose(f: Figure, mesh: Cloth, skin: ReturnType<typeof joints>, part?: number) {
  const { rest, bone, weight } = mesh, at = new Float32Array(rest.length), v = [0, 0, 0];
  for (let p = 0, i = 0; p < rest.length; p += 3, i += 4) {
    if (part !== undefined && f.s.carrier[bone[i]] !== part) continue;
    for (let k = i; k < i + 4; k++) {
      if (!weight[k]) continue;
      const j = bone[k];
      for (let c = 0; c < 3; c++) v[c] = rest[p + c] - f.s.bind[j][c];
      qrot(v, skin.turn[j], v);
      for (let c = 0; c < 3; c++) at[p + c] += (skin.place[j][c] + v[c]) * weight[k];
    }
  }
  return at;
}
/** Cast the leading points along the strike against the triangles in their
 * path. A negative distance means the swing must stop earlier. */
export function meeting(a: Doll, b: Doll, sn: number, cs: number) {
  const from = model(a), to = model(b), f = a.figure, other = b.figure;
  if (!from || !to) return;
  const name = f.actor.name, points = from.edge ?? [];
  if (!f.weapon) {
    const part = name === 'frontKick' || name === 'sideKick' ? B.foot[1] : name === 'knee' ? B.leg[1] : B.hand[name === 'jab' || name === 'backfist' ? 0 : 1];
    const skin = joints(f);
    for (const m of from.cloth) {
      const v = pose(f, m, skin, part);
      for (let k = 0; k < v.length; k += 3) if (f.s.carrier[m.bone[k / 3 * 4]] === part) points.push([v[k], v[k + 1], v[k + 2]]);
    }
  }
  if (!points.length) return;
  // Dense weapon vertices benefit from finer bins. Keep the four offset
  // boot rays in their original cell. Clip each triangle search to the
  // occupied rows and columns so long edges skip empty space.
  const cells = new Map<number, number[]>();
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  const key = (x: number, y: number) => x * 65536 + y, size = f.weapon ? 200 : 25;
  for (const [x, y, z] of points) {
    const u = x * cs - z * sn, i = Math.floor(u * size), j = Math.floor(y * size), k = key(i, j);
    left = Math.min(left, i);
    right = Math.max(right, i);
    bottom = Math.min(bottom, j);
    top = Math.max(top, j);
    let cell = cells.get(k);
    if (!cell) cells.set(k, cell = []);
    const ahead = x * sn + z * cs;
    cell.push(u, y, ahead);
    // A boot has a continuous sole. At a grazing contact the adjacent
    // leather can meet a fold even if the ray at the vertex misses it.
    if (name === 'frontKick' || name === 'sideKick') {
      for (const du of [-0.0015, 0.0015]) for (const dy of [-0.0015, 0.0015]) cell.push(u + du, y + dy, ahead);
    }
  }
  let gap = Infinity;
  const skin = joints(other);
  for (const m of to.cloth) {
    const v = pose(other, m, skin), idx = m.index;
    for (let k = 0; k < v.length; k += 3) {
      const x = v[k], z = v[k + 2];
      v[k] = cs * x - sn * z; v[k + 2] = sn * x + cs * z;
    }
    for (let k = 0; k < idx.length; k += 3) {
      const p = idx[k] * 3, q = idx[k + 1] * 3, r = idx[k + 2] * 3;
      const x = v[p], y = v[p + 1], ux = v[q] - x, uy = v[q + 1] - y, vx = v[r] - x, vy = v[r + 1] - y;
      const endX = Math.min(right, (x + Math.max(0, ux, vx)) * size);
      if (endX < left) continue;
      const startX = Math.max(left, Math.floor((x + Math.min(0, ux, vx)) * size));
      if (startX > endX) continue;
      const endY = Math.min(top, (y + Math.max(0, uy, vy)) * size);
      const startY = Math.max(bottom, Math.floor((y + Math.min(0, uy, vy)) * size));
      if (startY > endY) continue;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-10) continue;
      for (let i = startX; i <= endX; i++)
        for (let j = startY; j <= endY; j++) {
          const cell = cells.get(key(i, j));
          if (!cell) continue;
          for (let l = 0; l < cell.length; l += 3) {
            const a = cell[l], b = cell[l + 1], z = cell[l + 2];
            const u = ((a - x) * vy - (b - y) * vx) / det, w = ((b - y) * ux - (a - x) * uy) / det;
            if (u >= 0 && w >= 0 && u + w <= 1) gap = Math.min(gap, v[p + 2] * (1 - u - w) + u * v[q + 2] + w * v[r + 2] - z);
          }
        }
    }
  }
  return gap;
}
