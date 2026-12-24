import { Matrix4, Ray, Vector3, Vector4, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute } from 'three';
import type { CrowdClip } from './crowd';
import { capBits, capNames, ownCap } from './crowdParts';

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

/** Shape of a shell that is one small, open, nearly flat disc: one rim, no holes, nothing folded over. `round` is its share of a full circle. */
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
  return radius > largest ? undefined : { points, normal: normal.normalize(), middle, radius, flatness, round: area / (2 * Math.PI * radius ** 2) };
}

/** Whether closed cloth of what stays lies over a disc: the cut would not show it. */
function covered(geometry: BufferGeometry, clip: CrowdClip, corners: number[], lost: readonly string[]) {
  const { position, _parts: parts } = geometry.attributes,
    index = geometry.index!,
    [a, b, c, middle, normal, hit] = Array.from({ length: 6 }, () => new Vector3());
  for (let k = 0; k < corners.length; k += 3) {
    [a, b, c].forEach((v, j) => middle.add(v.fromBufferAttribute(position, corners[k + j])));
    normal.add(b.sub(a).cross(c.sub(a)));
  }
  const ray = new Ray(middle.divideScalar(corners.length), normal.normalize()).recast(0.004);
  for (let t = 0; t < index.count; t += 3) {
    const abc = [0, 1, 2].map(n => index.getX(t + n));
    if (abc.some(v => parts.getW(v) >= 1024 || lost.includes(clip.parts[parts.getX(v)])) || corners.includes(abc[0])) continue;
    [a, b, c].forEach((v, j) => v.fromBufferAttribute(position, abc[j]));
    if (ray.intersectTriangle(a, b, c, false, hit) && hit.distanceTo(ray.origin) < 0.04) return true;
  }
  return false;
}

/** Many bodies hang a disc of raw flesh inside each sleeve, hem and collar for the day that limb is lost. A wide swing bares it on
 * the whole body, so give every such disc the code of its cut: it is drawn only then (`ownCap`). A disc is a small, open, nearly flat
 * shell on the joint that stays, faces the limb that goes, and has that limb all around it. Returns the bits of all
 * cuts that show an end of their own. */
export function markRawEnds(geometry: BufferGeometry, clip: CrowdClip): number {
  const { position, _parts: parts, color } = geometry.attributes,
    index = geometry.index;
  if (!index || !parts || !clip.binds) return 0;
  const at = (i: number, out: Vector3) => out.fromBufferAttribute(position, i);
  const { place, shells } = joinShells(position, index);
  const [a, b, c, normal, middle, way] = Array.from({ length: 6 }, () => new Vector3());
  let height = 0;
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
    if (parts.getW(corners[0]) >= 1024) continue;
    const disc = flatDisc(corners, place, at, 0.085 * height);
    // A long strip of six triangles or more is the end of a strap or a hem.
    if (!disc || (triangles.length > 5 && disc.round < 0.42)) continue;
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
    const code = ownCode(best);
    if (!(clip.closedShoulder && /^arm/.test(rawEnds[best][1][0])) && !covered(geometry, clip, corners, rawEnds[best][1])) taken.add(code);
    for (const i of corners) {
      parts.setW(i, 1024 + code);
      color?.setX(i, painted);
    }
  }
  let ends = 0;
  for (const code of taken) if (code >= ownCap || (!code && clip.stumpCaps === 'folded')) ends |= capBits[code];
  return ends;
}

/** Cuts in the order of `cutWounds`: head, arm, forearm, leg, shin, hand. */
export const woundCuts = ['head', 'arm', 'foreArm', 'leg', 'shin', 'hand'] as const;
const noWounds = woundCuts.map(() => new Vector4(0, 0, 0, 0));
/** The wounds of a mesh, for a uniform that is read per draw. */
export const woundsOf = (geometry: BufferGeometry | undefined): readonly Vector4[] => (geometry?.userData.cutWounds as Vector4[] | undefined) ?? noWounds;

/** Many bodies are closed under a sleeve or trouser leg. Where such a limb has no raw end of its own, its cut leaves a round wound on
 * what stays: middle and radius in the rest pose, for the right side. The left one mirrors it (CivilianMaterial cutFlesh). */
export function cutWounds(geometry: BufferGeometry, { parts: names, binds, rawEnds: ends = 0 }: CrowdClip): Vector4[] {
  const { position, _parts: parts } = geometry.attributes,
    p = new Vector3(),
    out = new Vector3();
  const pivot = (joint: number) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds!, joint * 16).invert());
  return woundCuts.map(cut => {
    const name = cut === 'head' ? cut : cut + 'R',
      [keeps, lost] = rawEnds.find(([, limb]) => limb[0] === name)!,
      [stays, goes, next] = [keeps, name, lost[1]].map(joint => names.indexOf(joint));
    if (!parts || !binds || stays < 0 || goes < 0 || capNames.some((own, i) => i >= ownCap && own === name && ends & capBits[i])) return noWounds[0];
    const top = pivot(goes);
    if (cut === 'head') out.set(0, 1, 0);
    else if (cut === 'arm') out.set(0, -0.2, 1).normalize();
    else if (cut === 'leg') out.set(0, -1, 0);
    else out.copy(top).sub(pivot(stays)).normalize();
    // How thick the limb is where it goes, and how far out what stays reaches there.
    const bone = next >= 0 ? pivot(next).sub(top) : out.clone().multiplyScalar(0.1),
      length = bone.length(),
      girth: number[] = [];
    bone.normalize();
    const room = cut === 'leg' ? 0.09 : cut === 'arm' ? 0.07 : 0.05;
    let far = -Infinity;
    for (let i = 0; i < position.count; i++) {
      if (parts.getW(i) >= 1024) continue;
      p.fromBufferAttribute(position, i).sub(top);
      const across = cut === 'arm' || cut === 'leg' || cut === 'head' ? out : bone;
      if (parts.getX(i) === goes) {
        const along = p.dot(bone) / length;
        if (along > 0 && along < 0.7) girth.push(Math.sqrt(Math.max(0, p.lengthSq() - (along * length) ** 2)));
      } else if (parts.getX(i) === stays && Math.abs(p.dot(out)) < 0.16 && p.lengthSq() - p.dot(across) ** 2 < room ** 2) far = Math.max(far, p.dot(out));
    }
    if (!girth.length || far === -Infinity) return noWounds[0];
    girth.sort((a, b) => a - b);
    const radius = Math.min(0.1, Math.max(cut === 'hand' ? 0.036 : 0.045, (cut === 'hand' ? 0.75 : 0.8) * girth[Math.floor(0.7 * girth.length)]));
    return new Vector4(top.x + out.x * far, top.y + out.y * far, top.z + out.z * far, cut === 'head' ? Math.min(radius, 0.055) : radius);
  });
}
