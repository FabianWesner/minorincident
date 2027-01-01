import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three';
import type { InstancedGroup } from '../InstancedGroup';

/** Height of the drawn ground, or null where there is none. */
type Ground = (x: number, z: number) => number | null;
/** A wheel: the middle of its footprint, and what of the tyre can meet a road or a kerb. Both in the model's own frame. */
interface Wheel {
  x: number;
  z: number;
  /** Length of its contact along the car; a double axle reaches over both. */
  long: number;
  /** Width of the whole tyre, or of both where they are twin tyres. */
  wide: number;
  tread: Vector3[];
}

/** So much above its lowest point a tyre can still meet a kerb. */
const treadM = 0.2;
/** A simple model's tyre is round across too: it stands on its middle line, and its flanks reach so far to either side. */
const flankM = 0.3;
/** A tyre gives so much where the ground under four wheels is no plane. */
const squashM = 0.01;
/** Nothing parks steeper than this; beyond it the car is somewhere it was not meant to stand, and is left level. */
const steepest = 0.27;
const upright = 0.985;
const cellM = 0.05;

const known = new WeakMap<InstancedGroup, Wheel[] | null>();

/** Reads the four corners a model stands on out of its lowest vertices. A lorry's double axle counts as one corner. */
export function wheelsOf(batch: InstancedGroup): Wheel[] | null {
  const hit = known.get(batch);
  if (hit !== undefined) return hit;
  const low: Vector3[] = [],
    corner = new Vector3();
  const parts = batch.contactSurfaces.map(({ mesh, local }) => {
    const { geometry } = mesh;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    return { position: geometry.getAttribute('position'), local, floor: geometry.boundingBox!.clone().applyMatrix4(local).min.y };
  });
  let bottom = Infinity;
  const each = (below: () => number, visit: (v: Vector3) => void) => {
    for (const { position, local, floor } of parts) {
      if (floor > below()) continue;
      for (let i = 0; i < position.count; i++) visit(corner.fromBufferAttribute(position, i).applyMatrix4(local));
    }
  };
  parts.sort((a, b) => a.floor - b.floor);
  each(
    () => bottom,
    v => (bottom = Math.min(bottom, v.y)),
  );
  each(
    () => bottom + 2 * treadM,
    v => {
      if (v.y < bottom + 2 * treadM) low.push(v.clone());
    },
  );
  const wheels = cornersOf(low, bottom);
  known.set(batch, wheels);
  return wheels;
}

function cornersOf(low: Vector3[], bottom: number): Wheel[] | null {
  const foot = low.filter(v => v.y < bottom + 0.1);
  const middle = (of: 'x' | 'z') => {
    let min = Infinity,
      max = -Infinity;
    for (const v of foot) {
      min = Math.min(min, v[of]);
      max = Math.max(max, v[of]);
    }
    return (min + max) / 2;
  };
  const midX = middle('x'),
    midZ = middle('z'),
    wheels: Wheel[] = [];
  for (const front of [false, true])
    for (const right of [false, true]) {
      const mine = low.filter(v => v.x > midX === front && v.z > midZ === right);
      let floor = Infinity;
      for (const v of mine) floor = Math.min(floor, v.y);
      // A wreck may have lost a wheel; then there is nothing here to stand on.
      if (floor > bottom + treadM) return null;
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (const v of mine)
        if (v.y < floor + 0.03) {
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
          z0 = Math.min(z0, v.z);
          z1 = Math.max(z1, v.z);
        }
      // One vertex in each small cell, its lowest, says as much as the whole tyre.
      const cells = new Map<string, Vector3>();
      let inner = z0,
        outer = z1;
      for (const v of mine) {
        if (v.y > floor + treadM || v.x < x0 - 0.4 || v.x > x1 + 0.4 || v.z < z0 - flankM || v.z > z1 + flankM) continue;
        inner = Math.min(inner, v.z);
        outer = Math.max(outer, v.z);
        const key = `${Math.round(v.x / cellM)},${Math.round(v.z / cellM)}`,
          other = cells.get(key);
        if (!other || v.y < other.y) cells.set(key, v);
      }
      wheels.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, long: x1 - x0, wide: outer - inner, tread: [...cells.values()] });
    }
  return wheels;
}

const matrix = new Matrix4();
const point = new Vector3();

/** Metres of air under each wheel; less than nothing where it is in the ground. */
export function wheelGaps(wheels: readonly Wheel[], ref: Object3D, origin: readonly [number, number], ground: Ground): number[] {
  matrix.compose(ref.position, ref.quaternion, ref.scale);
  return wheels.map(({ tread }) => {
    let gap = Infinity;
    for (const v of tread) {
      point.copy(v).applyMatrix4(matrix);
      const height = ground(point.x + origin[0], point.z + origin[1]);
      if (height !== null) gap = Math.min(gap, point.y - height);
    }
    return gap;
  });
}

/** Lays an upright vehicle through its four wheels onto the drawn ground: half on a kerb it leans, instead of standing level with
 * two wheels in the air. Only the picture changes. Returns false, with the pose untouched, where that cannot be done. */
export function seatOnWheels(wheels: readonly Wheel[], ref: Object3D, origin: readonly [number, number], ground: Ground): boolean {
  const { x, y, z } = ref.position,
    turn = ref.quaternion.clone();
  const fail = () => {
    ref.position.set(x, y, z);
    ref.quaternion.copy(turn);
    return false;
  };
  const midX = wheels.reduce((sum, w) => sum + w.x, 0) / wheels.length,
    midZ = wheels.reduce((sum, w) => sum + w.z, 0) / wheels.length;
  let along = 0,
    across = 0;
  // The ground under a wheel changes a little as the car leans: a few rounds settle it.
  for (let round = 0; round < 5; round++) {
    const gaps = wheelGaps(wheels, ref, origin, ground);
    if (!gaps.every(Number.isFinite)) return fail();
    let lift = 0,
      xx = 0,
      zz = 0,
      xz = 0,
      xg = 0,
      zg = 0;
    wheels.forEach((w, i) => {
      const dx = (w.x - midX) * ref.scale.x,
        dz = (w.z - midZ) * ref.scale.z;
      lift -= gaps[i] / wheels.length;
      xx += dx * dx;
      zz += dz * dz;
      xz += dx * dz;
      xg -= dx * gaps[i];
      zg -= dz * gaps[i];
    });
    const det = xx * zz - xz * xz;
    if (det < 1e-6) return fail();
    const slopeX = (xg * zz - zg * xz) / det,
      slopeZ = (zg * xx - xg * xz) / det;
    along += slopeX;
    across += slopeZ;
    if (Math.hypot(along, across) > steepest) return fail();
    ref.rotateZ(Math.atan(slopeX));
    ref.rotateX(-Math.atan(slopeZ));
    ref.position.y += lift - slopeX * midX * ref.scale.x - slopeZ * midZ * ref.scale.z;
  }
  const gaps = wheelGaps(wheels, ref, origin, ground);
  if (!gaps.every(Number.isFinite)) return fail();
  const least = Math.min(...gaps);
  ref.position.y -= least + Math.min(squashM, (Math.max(...gaps) - least) / 2);
  return true;
}

const up = new Vector3();
/** Where the level put a vehicle that no body moves. */
export interface Parked {
  y: number;
  turn: Quaternion;
}
/** Stands upright, so that its wheels are what it stands on. */
export const onItsWheels = (turn: Quaternion) => up.set(0, 1, 0).applyQuaternion(turn).y > upright;

/** Rests a placement on the drawn ground with the model it is drawn with. A standing vehicle goes onto its wheels; everything else,
 * and whatever still moves, keeps the turn of its body and only goes up or down. Asked every frame, answers once per pose and model. */
export function restPlacement(
  ref: Object3D,
  batch: InstancedGroup,
  origin: readonly [number, number],
  vehicle: boolean,
  ground: Ground,
  levelGap: () => number,
): void {
  const data = ref.userData,
    prop = data.propSimY !== undefined;
  if (prop ? !data.propEnabled : !data.parked) return;
  if (!data.propContactDirty && data.propContactBatch === batch) return;
  const { y, turn } = prop ? { y: data.propSimY as number, turn: data.propSimTurn as Quaternion } : (data.parked as Parked);
  ref.position.y = y;
  ref.quaternion.copy(turn);
  data.propContactDirty = false;
  data.propContactBatch = batch;
  const wheels = vehicle && !data.propAwake && onItsWheels(turn) ? wheelsOf(batch) : null;
  data.seated = !!wheels && seatOnWheels(wheels, ref, origin, ground);
  if (data.seated || !prop) return;
  // Preserve body rotation; the selected mesh's seat/back can support a tipped chair.
  const gap = levelGap();
  if (Number.isFinite(gap)) ref.position.y -= data.propAwake ? Math.min(0, gap) : gap;
}
/** Compares without making anything: asked for every loose thing in every step. */
export const sameTurn = (a: Quaternion, q: readonly number[]) =>
  Math.abs(a.x - q[0]) < 1e-5 && Math.abs(a.y - q[1]) < 1e-5 && Math.abs(a.z - q[2]) < 1e-5 && Math.abs(a.w - q[3]) < 1e-5;
