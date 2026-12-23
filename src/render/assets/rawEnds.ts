import { Matrix4, Vector3, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute } from 'three';
import type { CrowdClip } from './crowd';
import { capNames, ownCap } from './crowdParts';

/** Joints that keep a raw end, and the joints that go with the cut, in the order of `capNames` (head to handR). */
const rawEnds: readonly [keeps: string, lost: readonly string[]][] = [
  ['torso', ['head']],
  ...['L', 'R'].map((k): [string, string[]] => ['torso', ['arm' + k, 'foreArm' + k, 'hand' + k]]),
  ...['L', 'R'].map((k): [string, string[]] => ['arm' + k, ['foreArm' + k, 'hand' + k]]),
  ...['L', 'R'].map((k): [string, string[]] => ['hip', ['leg' + k, 'shin' + k, 'foot' + k]]),
  ...['L', 'R'].map((k): [string, string[]] => ['leg' + k, ['shin' + k, 'foot' + k]]),
  ...['L', 'R'].map((k): [string, string[]] => ['foreArm' + k, ['hand' + k]]),
];
/** Code of the raw end of a cut that is no stump cap (`ownCap`). */
const ownCode = (cut: number) => ownCap + (cut ? cut - 1 : capNames.length - 1 - ownCap);
/** Colour of a raw end whose paint is in the albedo, unlike that of the stump caps. */
const painted = -1;

/** Triangles (by their first index) of every connected shell. Seams split vertices, so corners are joined by place. */
function joinShells(position: BufferAttribute | InterleavedBufferAttribute, index: BufferAttribute) {
  const places = new Map<string, number>(),
    place = Int32Array.from({ length: position.count }, (_, i) => {
      const key = [position.getX(i), position.getY(i), position.getZ(i)].map(v => Math.round(v * 5000)).join();
      if (!places.has(key)) places.set(key, places.size);
      return places.get(key)!;
    });
  const root = Int32Array.from({ length: places.size }, (_, i) => i);
  const find = (i: number) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (let t = 0; t < index.count; t += 3) for (const k of [1, 2]) root[find(place[index.getX(t + k)])] = find(place[index.getX(t)]);
  const shells = new Map<number, number[]>();
  for (let t = 0; t < index.count; t += 3) {
    const shell = find(place[index.getX(t)]);
    if (shells.has(shell)) shells.get(shell)!.push(t);
    else shells.set(shell, [t]);
  }
  return { place, shells };
}

/** Shape of a shell that is one small, open, nearly flat disc: one rim, no holes, nothing folded over. */
function flatDisc(corners: number[], place: Int32Array, at: (i: number, out: Vector3) => Vector3, largest: number) {
  const [a, b, c] = [0, 1, 2].map(() => new Vector3()),
    normal = new Vector3(),
    middle = new Vector3(),
    edges = new Map<string, number>(),
    points = new Set(corners.map(i => place[i]));
  let area = 0;
  for (let k = 0; k < corners.length; k += 3) {
    at(corners[k], a);
    const face = at(corners[k + 1], b)
      .sub(a)
      .cross(at(corners[k + 2], c).sub(a));
    area += face.length();
    normal.add(face);
    for (let e = 0; e < 3; e++) {
      const pair = [place[corners[k + e]], place[corners[k + ((e + 1) % 3)]]].sort((x, y) => x - y).join();
      edges.set(pair, (edges.get(pair) ?? 0) + 1);
    }
  }
  const rim = [...edges.values()].filter(n => n === 1).length,
    flatness = normal.length() / area;
  if (rim < 3 || rim > 16 || points.size - edges.size + corners.length / 3 !== 1 || !(flatness >= 0.45)) return;
  for (const i of corners) middle.add(at(i, a));
  middle.divideScalar(corners.length);
  const radius = Math.max(...corners.map(i => at(i, a).distanceTo(middle)));
  return radius > largest ? undefined : { points, normal: normal.normalize(), middle, radius, flatness };
}

/** Many bodies hang a disc of raw flesh inside each sleeve, hem and collar for the day that limb is lost. A wide swing bares it on
 * the whole body, so give every such disc the code of its cut: it is drawn only then (`ownCap`). A disc is a small, open, nearly flat
 * shell on the joint that stays, faces the limb that goes, and has that limb all around it. Returns whether the body has any. */
export function markRawEnds(geometry: BufferGeometry, clip: CrowdClip): boolean {
  const { position, _parts: parts, color } = geometry.attributes,
    index = geometry.index;
  if (!index || !parts || !clip.binds) return false;
  const at = (i: number, out: Vector3) => out.fromBufferAttribute(position, i);
  const { place, shells } = joinShells(position, index);
  const [a, b, c, normal, middle, way] = Array.from({ length: 6 }, () => new Vector3());
  let any = false,
    height = 0;
  for (let i = 0; i < position.count; i++) height = Math.max(height, position.getY(i));
  const pivots = clip.parts.map((_, j) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, j * 16).invert()));
  // The body may have raw ends of its own already.
  const taken = new Set<number>();
  for (let i = 0; i < parts.count; i++) taken.add(parts.getW(i) - 1024);
  /** Best disc of every cut. */
  const chosen = new Map<number, { corners: number[]; score: number }>();
  /** Middle of what a joint carries, or its pivot. */
  const towards = (joint: number) => {
    way.setScalar(0);
    let count = 0;
    for (let i = 0; i < position.count; i++) {
      if (parts.getX(i) !== joint || parts.getW(i) >= 1024) continue;
      way.add(at(i, a));
      count++;
    }
    return count ? way.divideScalar(count) : way.copy(pivots[joint]);
  };
  let radius = 0,
    points = new Set<number>();
  /** The limb goes on in front of the disc and lies all around it. A pocket, a pad or a patch has nothing in front. */
  const enclosed = (joint: string, limb: number[]) => {
    const u = b.set(normal.y, normal.z, normal.x).cross(normal).normalize(),
      v = c.crossVectors(normal, u),
      around = new Set<number>();
    let front = false;
    for (let i = 0; i < position.count; i++) {
      const own = limb.includes(parts.getX(i));
      if (parts.getW(i) >= 1024 || (!own && clip.parts[parts.getX(i)] !== joint)) continue;
      at(i, a).sub(middle);
      const rise = a.dot(normal);
      if (
        own &&
        !points.has(place[i]) &&
        rise > 0.03 &&
        rise < radius * 2 + 0.06 &&
        a.length() ** 2 - rise * rise < (radius * 1.7 + 0.01) ** 2
      )
        front = true;
      if (points.has(place[i]) || Math.abs(rise) > Math.max(0.05, radius)) continue;
      const x = a.dot(u),
        y = a.dot(v);
      if (Math.hypot(x, y) > radius * 0.6) around.add(Math.floor(((Math.atan2(y, x) + Math.PI) / Math.PI) * 4) % 8);
    }
    return front && around.size >= (limb.length === 2 && joint.startsWith('leg') ? 7 : 6);
  };
  for (const triangles of shells.values()) {
    if (triangles.length < 2 || triangles.length > 40) continue;
    const corners = triangles.flatMap(t => [0, 1, 2].map(k => index.getX(t + k)));
    if (parts.getW(corners[0]) >= 1024) {
      any ||= parts.getW(corners[0]) >= 1024 + ownCap;
      continue;
    }
    const disc = flatDisc(corners, place, at, 0.085 * height);
    if (!disc) continue;
    ({ points, radius } = disc);
    normal.copy(disc.normal);
    middle.copy(disc.middle);
    const votes = new Map<string, number>();
    for (const i of corners) {
      const joint = clip.parts[parts.getX(i)];
      votes.set(joint, (votes.get(joint) ?? 0) + 1);
    }
    const keeps = [...votes].sort((x, y) => y[1] - x[1])[0][0].replace(/^(neck|spine)$/, 'torso');
    let best = -1,
      facing = 0.3;
    for (const [code, [joint, lost]] of rawEnds.entries()) {
      const limb = lost.map(name => clip.parts.indexOf(name));
      if (joint !== keeps || limb[0] < 0 || taken.has(ownCode(code))) continue;
      const pivot = pivots[limb[0]],
        side = Math.sign(pivot.z);
      // The left leg's own, not one across the seat.
      if (pivot.distanceTo(middle) > 0.17 * height || (code && middle.z * side < 0.02 * height)) continue;
      // Which way the lost limb goes: an arm out and down, the others along the bone that stays or towards what hangs there.
      const share = lost[0].startsWith('arm')
        ? way.set(0, -0.5, 0.87 * side).dot(normal)
        : Math.max(
            code ? way.subVectors(middle, pivots[clip.parts.indexOf(joint)]).normalize().dot(normal) : -1,
            towards(limb[0]).sub(middle).normalize().dot(normal),
          );
      if (share > facing && (share > 0.6 || limb.length !== 2) && enclosed(joint, limb)) [best, facing] = [code, share];
    }
    const score = (facing * disc.flatness) / (0.1 + (best < 0 ? 0 : pivots[clip.parts.indexOf(rawEnds[best][1][0])].distanceTo(middle)));
    if (best >= 0 && !((chosen.get(best)?.score ?? 0) >= score)) chosen.set(best, { corners, score });
  }
  for (const [best, { corners }] of chosen) {
    any = true;
    const code = ownCode(best);
    for (const i of corners) {
      parts.setW(i, 1024 + code);
      color?.setX(i, painted);
    }
  }
  return any;
}
