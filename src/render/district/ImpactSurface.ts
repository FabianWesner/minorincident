import {
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  Ray,
  Raycaster,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Intersection,
  type Object3D,
} from 'three/webgpu';
import { paletteTokens } from '../../data/palette';
import semantic from '../../data/destructionParts.json' with { type: 'json' };
import { groundHit } from '../OcclusionGeometry';
import { InstancedGroup } from '../InstancedGroup';

export const REACH_RAYS = 16;
export const MAX_SCAN_TRIS = 1536;
export const MAX_CANDS = 64;
const MAX_REACH = 0.45;
const REACH_INSET = 0.006;
const TOUCH_TOL = 0.012;
const TOUCH_TOL_SQ = TOUCH_TOL * TOUCH_TOL;
const GRID_N = 8;
const GRID_MIN = -(MAX_REACH + 0.2);
const GRID_INV = GRID_N / ((MAX_REACH + 0.2) * 2);
const upAxis = new Vector3(0, 1, 0);
const altAxis = new Vector3(0, 0, 1);

const RAY_COS = new Float32Array(REACH_RAYS);
const RAY_SIN = new Float32Array(REACH_RAYS);
for (let k = 0; k < REACH_RAYS; k++) {
  const angle = (k * Math.PI * 2) / REACH_RAYS;
  RAY_COS[k] = Math.cos(angle);
  RAY_SIN[k] = Math.sin(angle);
}

/** Deterministic work counters for surface reach queries (counted, not timed). */
export const reachWork = {
  scans: 0,
  candidates: 0,
  touchChecks: 0,
  reset(): void {
    this.scans = 0;
    this.candidates = 0;
    this.touchChecks = 0;
  },
};

/** Canonical tangent basis around `normal` shared by surface measurement and stamp placement. */
export function tangentBasis(normal: Vector3, u: Vector3, v: Vector3): void {
  u.crossVectors(Math.abs(normal.y) > 0.95 ? altAxis : upAxis, normal).normalize();
  v.crossVectors(normal, u);
}

// Persistent scratch buffers reused across all surfaceReach calls (zero per-call allocations).
const candU0 = new Float32Array(MAX_CANDS);
const candV0 = new Float32Array(MAX_CANDS);
const candU1 = new Float32Array(MAX_CANDS);
const candV1 = new Float32Array(MAX_CANDS);
const candU2 = new Float32Array(MAX_CANDS);
const candV2 = new Float32Array(MAX_CANDS);
const candMinU = new Float32Array(MAX_CANDS);
const candMaxU = new Float32Array(MAX_CANDS);
const candMinV = new Float32Array(MAX_CANDS);
const candMaxV = new Float32Array(MAX_CANDS);
const candHit = new Uint8Array(MAX_CANDS);
const visited = new Uint8Array(MAX_CANDS);
const queue = new Int32Array(MAX_CANDS);
const ivLo = new Float32Array(MAX_CANDS);
const ivHi = new Float32Array(MAX_CANDS);
const cellHead = new Int32Array(GRID_N * GRID_N);
const cellEntryTri = new Int32Array(MAX_CANDS * GRID_N * GRID_N);
const cellEntryNext = new Int32Array(MAX_CANDS * GRID_N * GRID_N);
const seenStamp = new Uint32Array(MAX_CANDS);
let stampEpoch = 1;

function pointInTri2D(u: number, v: number, idx: number, eps: number): boolean {
  const u0 = candU0[idx],
    v0 = candV0[idx];
  const u1 = candU1[idx],
    v1 = candV1[idx];
  const u2 = candU2[idx],
    v2 = candV2[idx];
  const c0 = (u1 - u0) * (v - v0) - (v1 - v0) * (u - u0);
  const c1 = (u2 - u1) * (v - v1) - (v2 - v1) * (u - u1);
  const c2 = (u0 - u2) * (v - v2) - (v0 - v2) * (u - u2);
  const hasNeg = c0 < -eps || c1 < -eps || c2 < -eps;
  const hasPos = c0 > eps || c1 > eps || c2 > eps;
  return !(hasNeg && hasPos);
}

function ptSegDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax,
    dy = by - ay,
    lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-10 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  const qx = ax + t * dx - px,
    qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

function trisTouch2D(a: number, b: number, tolSq: number): boolean {
  const au0 = candU0[a],
    av0 = candV0[a],
    au1 = candU1[a],
    av1 = candV1[a],
    au2 = candU2[a],
    av2 = candV2[a];
  const bu0 = candU0[b],
    bv0 = candV0[b],
    bu1 = candU1[b],
    bv1 = candV1[b],
    bu2 = candU2[b],
    bv2 = candV2[b];

  if (ptSegDistSq(au0, av0, bu0, bv0, bu1, bv1) <= tolSq) return true;
  if (ptSegDistSq(au0, av0, bu1, bv1, bu2, bv2) <= tolSq) return true;
  if (ptSegDistSq(au0, av0, bu2, bv2, bu0, bv0) <= tolSq) return true;
  if (ptSegDistSq(au1, av1, bu0, bv0, bu1, bv1) <= tolSq) return true;
  if (ptSegDistSq(au1, av1, bu1, bv1, bu2, bv2) <= tolSq) return true;
  if (ptSegDistSq(au1, av1, bu2, bv2, bu0, bv0) <= tolSq) return true;
  if (ptSegDistSq(au2, av2, bu0, bv0, bu1, bv1) <= tolSq) return true;
  if (ptSegDistSq(au2, av2, bu1, bv1, bu2, bv2) <= tolSq) return true;
  if (ptSegDistSq(au2, av2, bu2, bv2, bu0, bv0) <= tolSq) return true;

  if (ptSegDistSq(bu0, bv0, au0, av0, au1, av1) <= tolSq) return true;
  if (ptSegDistSq(bu0, bv0, au1, av1, au2, av2) <= tolSq) return true;
  if (ptSegDistSq(bu0, bv0, au2, av2, au0, av0) <= tolSq) return true;
  if (ptSegDistSq(bu1, bv1, au0, av0, au1, av1) <= tolSq) return true;
  if (ptSegDistSq(bu1, bv1, au1, av1, au2, av2) <= tolSq) return true;
  if (ptSegDistSq(bu1, bv1, au2, av2, au0, av0) <= tolSq) return true;
  if (ptSegDistSq(bu2, bv2, au0, av0, au1, av1) <= tolSq) return true;
  if (ptSegDistSq(bu2, bv2, au1, av1, au2, av2) <= tolSq) return true;
  if (ptSegDistSq(bu2, bv2, au2, av2, au0, av0) <= tolSq) return true;

  return false;
}

const _inv = new Matrix4();
const _lp = new Vector3();
const _u0 = new Vector3();
const _v0 = new Vector3();

const scanCtx = {
  minX: 0,
  maxX: 0,
  minY: 0,
  maxY: 0,
  minZ: 0,
  maxZ: 0,
  u0x: 0,
  u0y: 0,
  u0z: 0,
  v0x: 0,
  v0y: 0,
  v0z: 0,
  nx: 0,
  ny: 0,
  nz: 0,
  px: 0,
  py: 0,
  pz: 0,
  normalSign: 1,
  hitFaceIndex: -1,
  count: 0,
  scanned: 0,
  m0: 0,
  m1: 0,
  m2: 0,
  m4: 0,
  m5: 0,
  m6: 0,
  m8: 0,
  m9: 0,
  m10: 0,
  m12: 0,
  m13: 0,
  m14: 0,
};

function inspectTriangle(
  ti: number,
  pos: ReturnType<BufferGeometry['getAttribute']>,
  posArr: ArrayLike<number> | undefined,
  idxArr: ArrayLike<number> | undefined,
): boolean {
  const c = scanCtx;
  reachWork.scans++;
  c.scanned++;
  const base = ti * 3;
  const i0 = idxArr ? idxArr[base] : base;
  const i1 = idxArr ? idxArr[base + 1] : base + 1;
  const i2 = idxArr ? idxArr[base + 2] : base + 2;

  let ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number;
  if (posArr) {
    const o0 = i0 * 3, o1 = i1 * 3, o2 = i2 * 3;
    ax = posArr[o0]; bx = posArr[o1]; cx = posArr[o2];
    if ((ax < c.minX && bx < c.minX && cx < c.minX) || (ax > c.maxX && bx > c.maxX && cx > c.maxX)) return true;
    ay = posArr[o0 + 1]; by = posArr[o1 + 1]; cy = posArr[o2 + 1];
    if ((ay < c.minY && by < c.minY && cy < c.minY) || (ay > c.maxY && by > c.maxY && cy > c.maxY)) return true;
    az = posArr[o0 + 2]; bz = posArr[o1 + 2]; cz = posArr[o2 + 2];
    if ((az < c.minZ && bz < c.minZ && cz < c.minZ) || (az > c.maxZ && bz > c.maxZ && cz > c.maxZ)) return true;
  } else {
    ax = pos.getX(i0); bx = pos.getX(i1); cx = pos.getX(i2);
    if ((ax < c.minX && bx < c.minX && cx < c.minX) || (ax > c.maxX && bx > c.maxX && cx > c.maxX)) return true;
    ay = pos.getY(i0); by = pos.getY(i1); cy = pos.getY(i2);
    if ((ay < c.minY && by < c.minY && cy < c.minY) || (ay > c.maxY && by > c.maxY && cy > c.maxY)) return true;
    az = pos.getZ(i0); bz = pos.getZ(i1); cz = pos.getZ(i2);
    if ((az < c.minZ && bz < c.minZ && cz < c.minZ) || (az > c.maxZ && bz > c.maxZ && cz > c.maxZ)) return true;
  }

  const wax = c.m0 * ax + c.m4 * ay + c.m8 * az + c.m12;
  const way = c.m1 * ax + c.m5 * ay + c.m9 * az + c.m13;
  const waz = c.m2 * ax + c.m6 * ay + c.m10 * az + c.m14;
  const wbx = c.m0 * bx + c.m4 * by + c.m8 * bz + c.m12;
  const wby = c.m1 * bx + c.m5 * by + c.m9 * bz + c.m13;
  const wbz = c.m2 * bx + c.m6 * by + c.m10 * bz + c.m14;
  const wcx = c.m0 * cx + c.m4 * cy + c.m8 * cz + c.m12;
  const wcy = c.m1 * cx + c.m5 * cy + c.m9 * cz + c.m13;
  const wcz = c.m2 * cx + c.m6 * cy + c.m10 * cz + c.m14;

  const e1x = wbx - wax,
    e1y = wby - way,
    e1z = wbz - waz;
  const e2x = wcx - wax,
    e2y = wcy - way,
    e2z = wcz - waz;
  const tnx = e1y * e2z - e1z * e2y;
  const tny = e1z * e2x - e1x * e2z;
  const tnz = e1x * e2y - e1y * e2x;
  const area2 = Math.hypot(tnx, tny, tnz);
  if (area2 < 1e-8 || ((tnx * c.nx + tny * c.ny + tnz * c.nz) * c.normalSign) / area2 < 0.78) return true;

  const dax = wax - c.px,
    day = way - c.py,
    daz = waz - c.pz;
  const dbx = wbx - c.px,
    dby = wby - c.py,
    dbz = wbz - c.pz;
  const dcx = wcx - c.px,
    dcy = wcy - c.py,
    dcz = wcz - c.pz;
  if (
    Math.abs(dax * c.nx + day * c.ny + daz * c.nz) > 0.06 ||
    Math.abs(dbx * c.nx + dby * c.ny + dbz * c.nz) > 0.06 ||
    Math.abs(dcx * c.nx + dcy * c.ny + dcz * c.nz) > 0.06
  )
    return true;

  if (c.count >= MAX_CANDS) return false;
  const idx = c.count++;
  const tu0 = dax * c.u0x + day * c.u0y + daz * c.u0z;
  const tv0 = dax * c.v0x + day * c.v0y + daz * c.v0z;
  const tu1 = dbx * c.u0x + dby * c.u0y + dbz * c.u0z;
  const tv1 = dbx * c.v0x + dby * c.v0y + dbz * c.v0z;
  const tu2 = dcx * c.u0x + dcy * c.u0y + dcz * c.u0z;
  const tv2 = dcx * c.v0x + dcy * c.v0y + dcz * c.v0z;

  candU0[idx] = tu0;
  candV0[idx] = tv0;
  candU1[idx] = tu1;
  candV1[idx] = tv1;
  candU2[idx] = tu2;
  candV2[idx] = tv2;
  candMinU[idx] = tu0 < tu1 ? (tu0 < tu2 ? tu0 : tu2) : tu1 < tu2 ? tu1 : tu2;
  candMaxU[idx] = tu0 > tu1 ? (tu0 > tu2 ? tu0 : tu2) : tu1 > tu2 ? tu1 : tu2;
  candMinV[idx] = tv0 < tv1 ? (tv0 < tv2 ? tv0 : tv2) : tv1 < tv2 ? tv1 : tv2;
  candMaxV[idx] = tv0 > tv1 ? (tv0 > tv2 ? tv0 : tv2) : tv1 > tv2 ? tv1 : tv2;
  candHit[idx] = ti === c.hitFaceIndex ? 1 : 0;
  reachWork.candidates++;
  return true;
}

/** Collect coplanar triangles around `point` into module-level scratch arrays. Returns count, or -1 if capped. */
function collectCoplanar(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  point: Vector3,
  normal: Vector3,
  flipped: boolean,
  hitFaceIndex?: number,
): number {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count < 3) return 0;
  const index = geometry.index;
  const triCount = Math.floor((index ? index.count : pos.count) / 3);
  if (!triCount) return 0;

  _inv.copy(matrixWorld).invert();
  _lp.copy(point).applyMatrix4(_inv);
  const e = matrixWorld.elements;
  const minScale = Math.min(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
  if (minScale < 1e-4) return 0;
  const localLimit = (MAX_REACH + 0.15) / minScale;
  tangentBasis(normal, _u0, _v0);

  const c = scanCtx;
  c.minX = _lp.x - localLimit;
  c.maxX = _lp.x + localLimit;
  c.minY = _lp.y - localLimit;
  c.maxY = _lp.y + localLimit;
  c.minZ = _lp.z - localLimit;
  c.maxZ = _lp.z + localLimit;
  c.u0x = _u0.x;
  c.u0y = _u0.y;
  c.u0z = _u0.z;
  c.v0x = _v0.x;
  c.v0y = _v0.y;
  c.v0z = _v0.z;
  c.nx = normal.x;
  c.ny = normal.y;
  c.nz = normal.z;
  c.px = point.x;
  c.py = point.y;
  c.pz = point.z;
  c.normalSign = flipped ? -1 : 1;
  c.hitFaceIndex = hitFaceIndex ?? -1;
  c.count = 0;
  c.scanned = 0;
  c.m0 = e[0];
  c.m1 = e[1];
  c.m2 = e[2];
  c.m4 = e[4];
  c.m5 = e[5];
  c.m6 = e[6];
  c.m8 = e[8];
  c.m9 = e[9];
  c.m10 = e[10];
  c.m12 = e[12];
  c.m13 = e[13];
  c.m14 = e[14];

  const directPos = !('isInterleavedBufferAttribute' in pos && pos.isInterleavedBufferAttribute) && pos.itemSize === 3;
  const posArr = directPos ? pos.array : undefined;
  const idxArr = index ? index.array : undefined;

  if (triCount <= MAX_SCAN_TRIS) {
    for (let ti = 0; ti < triCount; ti++) {
      if (!inspectTriangle(ti, pos, posArr, idxArr)) return -1;
    }
  } else if (hitFaceIndex !== undefined && hitFaceIndex >= 0 && hitFaceIndex < triCount) {
    if (!inspectTriangle(hitFaceIndex, pos, posArr, idxArr)) return -1;
    for (let d = 1; c.scanned < MAX_SCAN_TRIS; d++) {
      const hi = hitFaceIndex + d;
      if (hi < triCount) {
        if (!inspectTriangle(hi, pos, posArr, idxArr)) return -1;
        if (c.scanned >= MAX_SCAN_TRIS) break;
      }
      const lo = hitFaceIndex - d;
      if (lo >= 0 && !inspectTriangle(lo, pos, posArr, idxArr)) return -1;
      if (hi >= triCount && lo < 0) break;
    }
  } else {
    const limit = Math.min(triCount, MAX_SCAN_TRIS);
    for (let ti = 0; ti < limit; ti++) {
      if (!inspectTriangle(ti, pos, posArr, idxArr)) return -1;
    }
  }
  return c.count;
}

function clampCell(val: number): number {
  const c = Math.floor((val - GRID_MIN) * GRID_INV);
  return c < 0 ? 0 : c >= GRID_N ? GRID_N - 1 : c;
}

function connectedComponent(candCount: number): number {
  visited.fill(0, 0, candCount);
  cellHead.fill(-1);
  let entryCount = 0;
  for (let i = 0; i < candCount; i++) {
    const x0 = clampCell(candMinU[i] - TOUCH_TOL);
    const x1 = clampCell(candMaxU[i] + TOUCH_TOL);
    const y0 = clampCell(candMinV[i] - TOUCH_TOL);
    const y1 = clampCell(candMaxV[i] + TOUCH_TOL);
    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * GRID_N;
      for (let cx = x0; cx <= x1; cx++) {
        const cell = row + cx;
        cellEntryTri[entryCount] = i;
        cellEntryNext[entryCount] = cellHead[cell];
        cellHead[cell] = entryCount++;
      }
    }
  }

  let qLen = 0;
  for (let i = 0; i < candCount; i++) {
    if (candHit[i] || pointInTri2D(0, 0, i, 0.008)) {
      visited[i] = 1;
      queue[qLen++] = i;
    }
  }

  for (let head = 0; head < qLen; head++) {
    const cur = queue[head];
    const cMinU = candMinU[cur] - TOUCH_TOL;
    const cMaxU = candMaxU[cur] + TOUCH_TOL;
    const cMinV = candMinV[cur] - TOUCH_TOL;
    const cMaxV = candMaxV[cur] + TOUCH_TOL;
    const x0 = clampCell(cMinU);
    const x1 = clampCell(cMaxU);
    const y0 = clampCell(cMinV);
    const y1 = clampCell(cMaxV);

    if (++stampEpoch === 0xffffffff) {
      seenStamp.fill(0);
      stampEpoch = 1;
    }
    const epoch = stampEpoch;

    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * GRID_N;
      for (let cx = x0; cx <= x1; cx++) {
        for (let entry = cellHead[row + cx]; entry !== -1; entry = cellEntryNext[entry]) {
          const j = cellEntryTri[entry];
          if (visited[j] || seenStamp[j] === epoch) continue;
          seenStamp[j] = epoch;
          if (cMaxU < candMinU[j] || candMaxU[j] < cMinU || cMaxV < candMinV[j] || candMaxV[j] < cMinV) continue;
          reachWork.touchChecks++;
          if (trisTouch2D(cur, j, TOUCH_TOL_SQ)) {
            visited[j] = 1;
            queue[qLen++] = j;
          }
        }
      }
    }
  }
  return qLen;
}

function triRayInterval(idx: number, dx: number, dy: number, ivIdx: number): boolean {
  const u0 = candU0[idx],
    v0 = candV0[idx];
  const u1 = candU1[idx],
    v1 = candV1[idx];
  const u2 = candU2[idx],
    v2 = candV2[idx];
  const s0 = u0 * dx + v0 * dy,
    s1 = u1 * dx + v1 * dy,
    s2 = u2 * dx + v2 * dy;
  const w0 = -u0 * dy + v0 * dx,
    w1 = -u1 * dy + v1 * dx,
    w2 = -u2 * dy + v2 * dx;
  let lo = Infinity,
    hi = -Infinity;

  // Edge 0-1
  if ((w0 <= 1e-4 && w1 >= -1e-4) || (w1 <= 1e-4 && w0 >= -1e-4)) {
    const dw = w1 - w0;
    if (Math.abs(dw) < 1e-6) {
      if (s0 < lo) lo = s0;
      if (s1 < lo) lo = s1;
      if (s0 > hi) hi = s0;
      if (s1 > hi) hi = s1;
    } else {
      const frac = -w0 / dw;
      if (frac >= -1e-4 && frac <= 1 + 1e-4) {
        const s = s0 + frac * (s1 - s0);
        if (s < lo) lo = s;
        if (s > hi) hi = s;
      }
    }
  }
  // Edge 1-2
  if ((w1 <= 1e-4 && w2 >= -1e-4) || (w2 <= 1e-4 && w1 >= -1e-4)) {
    const dw = w2 - w1;
    if (Math.abs(dw) < 1e-6) {
      if (s1 < lo) lo = s1;
      if (s2 < lo) lo = s2;
      if (s1 > hi) hi = s1;
      if (s2 > hi) hi = s2;
    } else {
      const frac = -w1 / dw;
      if (frac >= -1e-4 && frac <= 1 + 1e-4) {
        const s = s1 + frac * (s2 - s1);
        if (s < lo) lo = s;
        if (s > hi) hi = s;
      }
    }
  }
  // Edge 2-0
  if ((w2 <= 1e-4 && w0 >= -1e-4) || (w0 <= 1e-4 && w2 >= -1e-4)) {
    const dw = w0 - w2;
    if (Math.abs(dw) < 1e-6) {
      if (s2 < lo) lo = s2;
      if (s0 < lo) lo = s0;
      if (s2 > hi) hi = s2;
      if (s0 > hi) hi = s0;
    } else {
      const frac = -w2 / dw;
      if (frac >= -1e-4 && frac <= 1 + 1e-4) {
        const s = s2 + frac * (s0 - s2);
        if (s < lo) lo = s;
        if (s > hi) hi = s;
      }
    }
  }

  if (hi > 0 && lo <= hi) {
    ivLo[ivIdx] = lo > 0 ? lo : 0;
    ivHi[ivIdx] = hi;
    return true;
  }
  return false;
}

/** Measure how far the connected coplanar surface extends from `point` along 16 tangent rays into `out`.
 * Returns false if no patch was found or if the surface exceeded the candidate cap. */
export function measureSurfaceReach(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  point: Vector3,
  normal: Vector3,
  flipped: boolean,
  hitFaceIndex: number | undefined,
  out: Float32Array,
): boolean {
  const candCount = collectCoplanar(geometry, matrixWorld, point, normal, flipped, hitFaceIndex);
  if (candCount <= 0) return false;
  const patchCount = connectedComponent(candCount);
  if (patchCount <= 0) return false;

  for (let k = 0; k < REACH_RAYS; k++) {
    const dx = RAY_COS[k],
      dy = RAY_SIN[k];
    let ivCount = 0;
    for (let p = 0; p < patchCount; p++) {
      if (triRayInterval(queue[p], dx, dy, ivCount)) ivCount++;
    }
    // Insertion sort intervals by ivLo (ivCount <= MAX_CANDS).
    for (let i = 1; i < ivCount; i++) {
      const lo = ivLo[i],
        hi = ivHi[i];
      let j = i - 1;
      while (j >= 0 && ivLo[j] > lo) {
        ivLo[j + 1] = ivLo[j];
        ivHi[j + 1] = ivHi[j];
        j--;
      }
      ivLo[j + 1] = lo;
      ivHi[j + 1] = hi;
    }
    let cur = 0;
    for (let i = 0; i < ivCount; i++) {
      if (ivLo[i] <= cur + 0.008 && ivHi[i] > cur) cur = ivHi[i];
    }
    const clamped = cur - REACH_INSET;
    out[k] = clamped <= 0 ? 0 : clamped >= MAX_REACH ? MAX_REACH : clamped;
  }
  return true;
}

export const finishes = {
  plaster: [0xffe6bc, 0xb45939, 0x502f27],
  brick: [0xf8c595, 0xa9442d, 0x432820],
  stone: [0xffefd0, 0x998e81, 0x443d39],
  metal: [0xfff3cf, 0x84969e, 0x182635],
  wood: [0xffdc92, 0xb37337, 0x4b261d],
  glass: [0xf2ffff, 0x97e2ef, 0x24455a],
  hedge: [0xcfe86c, 0x628b39, 0x203622],
  cloth: [0xffdca9, 0xb18968, 0x412b33],
  earth: [0xe8c384, 0xa37548, 0x513524],
  water: [0xeeffff, 0xa2e9fa, 0x35788b],
} as const;
export type Finish = keyof typeof finishes;

/** Named model parts win over the placement's primary finish. */
export function surfaceFinish(asset: string, part = ''): Finish {
  const name = part.toLowerCase();
  if (/glass|window|windshield|pane\b/.test(name)) return 'glass';
  if (/awning|fabric|canvas|curtain/.test(name)) return 'cloth';
  if (/door|shutter|timber|plank|wood/.test(name) && !asset.startsWith('veh.')) return 'wood';
  if (/steel|rail|iron|metal|balcony|pipe/.test(name)) return 'metal';
  if (/pond|river-water|pool|water-surface/.test(name + ' ' + asset)) return 'water';
  if (/foliage|leaves|hedge|bush|reeds|flower/.test(name + ' ' + asset)) return 'hedge';
  if (/gravel|grass|dirt|soil|earth|mud/.test(name + ' ' + asset)) return 'earth';
  if (/picket|privacy|wood|barn|timber|shed|crate|bench|chair|[.-]tree|pole|stall|table|log-|feeder|pallet|barricade|cross$/.test(asset))
    return 'wood';
  if (/sandbag|tent|stretcher|laundry|umbrella|cloth/.test(asset)) return 'cloth';
  if (/brick|collapsed-facade|apartment|storefront/.test(asset + ' ' + name)) return 'brick';
  if (/stone|concrete|pillar|rock|wall|bridge|rubble|jersey|tunnel|metro|crater/.test(asset + ' ' + name)) return 'stone';
  if (/glass/.test(asset)) return 'glass';
  return asset.startsWith('bld.') ? 'plaster' : 'metal';
}

export interface SurfaceProbe {
  geometry: BufferGeometry;
  matrixWorld: Matrix4;
  flipped: boolean;
  faceIndex?: number;
}

export interface Contact {
  point: Vector3;
  normal: Vector3;
  finish: Finish;
  rail?: boolean;
  owner?: Object3D;
  motion?: (out: Matrix4) => Matrix4 | undefined;
  id?: string;
  /** Safe in-plane reach from `point` along 16 canonical tangent rays around `normal`. */
  reach?: Float32Array;
  /** Transient hit-surface descriptor consumed synchronously by ImpactMarks.stamp when near and on-screen. */
  surface?: SurfaceProbe;
}

/** Query the current partition including just the live indices of a sliced instance. The broad phase
 * runs once per volley. No cloning of a placement, no persistent copies of streamed meshes. */
export class ImpactSurface {
  private readonly ray = new Raycaster();
  private readonly probe = new Mesh();
  private readonly scratch = new Vector3();
  private readonly sphere = new Sphere();
  private readonly localRay = new Ray();
  private readonly invWorld = new Matrix4();
  private readonly normalMat = new Matrix3();
  private readonly modelMat = new Matrix4();
  private readonly invModel = new Matrix4();
  private readonly localPt = new Vector3();
  private readonly bestWorld = new Matrix4();
  private readonly bestProbe: SurfaceProbe = { geometry: undefined as unknown as BufferGeometry, matrixWorld: this.bestWorld, flipped: false };
  private readonly hits: Intersection[] = [];
  private readonly surfaces: { mesh: Mesh; asset: string; group?: InstancedGroup }[] = [];
  private scene?: Object3D;
  collect(scene: Object3D, ridden?: number | null): void {
    this.scene = scene;
    this.surfaces.length = 0;
    scene.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const group = node.parent instanceof InstancedGroup ? node.parent : undefined;
      const asset = group?.name.startsWith('inst:') ? group.name.slice(5) : node.userData.scenery;
      // A hatch gun can fire from inside its own hull.
      if (!asset || (ridden != null && node.userData.sceneryVehicle === ridden)) return;
      if (!group && node.matrixWorldAutoUpdate) node.updateWorldMatrix(true, false);
      this.surfaces.push({ mesh: node, asset, group });
    });
  }
  trace(origin: Vector3, direction: Vector3, range: number): Contact | undefined {
    const { ray, probe, sphere, hits, localRay, invWorld, normalMat, modelMat, invModel, localPt } = this;
    ray.set(origin, direction);
    ray.far = range;
    let contact: Contact | undefined;
    let bestGeo: BufferGeometry | undefined;
    let bestFlipped = false;
    let bestFaceIndex: number | undefined;
    for (const { mesh, asset, group } of this.surfaces) {
      const instanced = mesh instanceof InstancedMesh;
      if (instanced && !mesh.count) continue;
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (instanced && mesh.boundingSphere && !this.close(sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld))) continue;
      probe.geometry = geometry;
      probe.material = mesh.material;
      const count = instanced ? mesh.count : 1;
      for (let index = 0; index < count; index++) {
        if (instanced) {
          mesh.getMatrixAt(index, probe.matrixWorld);
          probe.matrixWorld.premultiply(mesh.matrixWorld);
        } else probe.matrixWorld.copy(mesh.matrixWorld);
        if (!this.close(sphere.copy(geometry.boundingSphere!).applyMatrix4(probe.matrixWorld))) continue;
        if (!instanced) {
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          localRay.copy(ray.ray).applyMatrix4(invWorld.copy(mesh.matrixWorld).invert());
          if (!localRay.intersectBox(geometry.boundingBox!, this.scratch)) continue;
        }
        hits.length = 0;
        const ground = instanced ? undefined : groundHit(mesh, ray);
        if (ground === undefined) probe.raycast(ray, hits);
        else if (ground) hits.push(ground);
        for (const hit of hits) {
          if (!hit.face || hit.distance > ray.far) continue;
          const normal = hit.face.normal.clone().applyMatrix3(normalMat.getNormalMatrix(probe.matrixWorld)).normalize();
          const flipped = normal.dot(direction) > 0;
          if (flipped) normal.negate();
          const owner: Object3D | undefined = group?.referenceFor(mesh, index) ?? mesh.userData.sceneryOwner;
          ray.far = hit.distance;
          // Static batching merges doors and windows with the shell. Recover their authored
          // semantic zone in prototype space and consult the original per-vertex swatch.
          const zones = semantic[asset as keyof typeof semantic];
          let zone: (typeof zones)[number] | undefined;
          if (zones) {
            const model = owner && group ? modelMat.multiplyMatrices(group.matrixWorld, owner.matrixWorld) : probe.matrixWorld;
            localPt.copy(hit.point).applyMatrix4(invModel.copy(model).invert());
            zone = zones.find(
              z =>
                localPt.x >= z.min[0] - 0.01 &&
                localPt.x <= z.max[0] + 0.01 &&
                localPt.y >= z.min[1] - 0.01 &&
                localPt.y <= z.max[1] + 0.01 &&
                localPt.z >= z.min[2] - 0.01 &&
                localPt.z <= z.max[2] + 0.01,
            );
          }
          const token = paletteTokens[geometry.getAttribute('_palette')?.getX(hit.face.a)];
          const detail = zone?.name ?? (asset.startsWith('bld.') || asset.startsWith('veh.') ? token : '');
          const finish = surfaceFinish(asset, mesh.name + ' ' + (detail ?? ''));
          contact = {
            point: hit.point,
            normal,
            finish,
            rail: finish === 'metal' && (/fence|rail/.test(asset) || asset === 'metal'),
            owner,
            motion: owner && group ? group.impactPose(mesh, owner) : this.meshMotion(mesh),
            id: owner?.userData.placementId,
          };
          if (ground) {
            bestGeo = undefined;
          } else {
            bestGeo = geometry;
            this.bestWorld.copy(probe.matrixWorld);
            bestFlipped = flipped;
            bestFaceIndex = hit.faceIndex ?? undefined;
          }
        }
      }
    }
    hits.length = 0;
    if (contact && bestGeo) {
      this.bestProbe.geometry = bestGeo;
      this.bestProbe.flipped = bestFlipped;
      this.bestProbe.faceIndex = bestFaceIndex;
      contact.surface = this.bestProbe;
    }
    return contact;
  }
  /** Loose interaction meshes can move, close or be replaced independently of the district batches. */
  private meshMotion(mesh: Mesh): Contact['motion'] {
    if (!mesh.matrixWorldAutoUpdate || mesh instanceof InstancedMesh) return;
    const scene = this.scene;
    return out => {
      for (let node: Object3D = mesh; node !== scene; node = node.parent) {
        if (!node.visible || !node.parent) return;
      }
      mesh.updateWorldMatrix(true, false);
      return out.copy(mesh.matrixWorld);
    };
  }
  private close(sphere: Sphere): boolean {
    const ray = this.ray;
    return (
      sphere.radius > 0 &&
      ray.ray.origin.distanceToSquared(sphere.center) < (ray.far + sphere.radius) ** 2 &&
      ray.ray.intersectsSphere(sphere)
    );
  }
  clear(): void {
    this.scene = undefined;
    this.surfaces.length = 0;
    this.bestProbe.geometry = undefined as unknown as BufferGeometry;
  }
}
