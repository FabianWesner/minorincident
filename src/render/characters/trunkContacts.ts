import { type BufferGeometry, Vector3 } from 'three';
import type { CrowdClip } from '../assets/crowd';
import { framesPerClip, infectedClips } from './crowdClipNames';
import { premultiplyRow, skinnedVertexMatrix } from './skinnedCrowd';

/** The trunk of a lying body may stay this much higher than on the nearest level, its hair that much lower (m); and how far a vertex goes. */
const gap = 0.03,
  most = 0.25;
/** The outline of a limb follows the nearest level by no more than this (m): further, or with other joint weights, hands and hems tear. */
const nudge = 0.025;
/** Evenly spread directions in which the outline is compared. */
const directions = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 48,
    r = Math.sqrt(1 - y * y),
    turn = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(turn), y, r * Math.sin(turn)] as const;
});

function surface(geometry: BufferGeometry) {
  const { position } = geometry.attributes,
    packed = geometry.getAttribute('_parts'),
    part = packed ?? geometry.getAttribute('_part_index'),
    emissive = geometry.getAttribute('_emissive'),
    vein = geometry.getAttribute('_vein');
  // Eye discs and hidden joint caps bear nothing.
  const outer = (i: number) => (packed ? packed.getZ(i) : (emissive?.getX(i) ?? 0)) <= 1.5 && (packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) < 1024;
  return { position, part, outer, skin: geometry.getAttribute('_skin'), at: new Vector3() };
}

/** Gives a coarse detail level the points its body lies on. Reduced to two dozen vertices a back has none that bends like the place where it
 * touches the road: in the same pose the Mega hung 17 cm over it. Where that happens the closest vertex of hip or torso goes to a
 * lowest place of the nearest level and takes its joint weights. A strand of hair that sticks in the road goes back to the head's
 * surface in the same way. Nothing else moves that far: matched as a whole, sleeves, hems and hands tear.
 * `clip` holds the poses of the nearest level, `falls` the ones that end lying. */
export function bearBody(geometry: BufferGeometry, near: BufferGeometry, clip: CrowdClip, falls: readonly string[]): void {
  const [model, own] = [surface(near), surface(geometry)],
    of = (side: ReturnType<typeof surface>, name: string) =>
      Array.from({ length: side.position.count }, (_, i) => i).filter(i => clip.parts[side.part.getX(i)] === name && side.outer(i)),
    trunk = ['hip', 'torso', 'body'].map(name => ({ there: of(model, name), here: of(own, name) })).filter(({ there, here }) => there.length && here.length),
    head = { there: of(model, 'head'), here: of(own, 'head') },
    done = new Set<number>();
  const away = (i: number, tip: number) => model.at.set(...place(model, tip)).distanceTo(own.at.set(...place(own, i)));
  const nearest = (among: readonly number[], measure: (i: number) => number) => among.reduce((best, i) => (best < 0 || measure(i) < measure(best) ? i : best), -1);
  for (const name of falls) {
    const row = (infectedClips.indexOf(name as (typeof infectedClips)[number]) + 1) * framesPerClip - 1;
    const lows = trunk.map(({ there }) => lowest(clip, model, there, row)),
      goal = Math.min(...lows.map(([y]) => y));
    if (Math.min(...trunk.map(({ here }) => lowest(clip, own, here, row)[0])) > goal + gap) {
      const pairs = trunk
        .flatMap(({ here }, k) => {
          const [y, tip] = lows[k],
            i = nearest(here.filter(v => !done.has(v)), v => away(v, tip));
          return y < goal + gap && i >= 0 ? [{ i, tip, far: away(i, tip) }] : [];
        })
        .sort((x, y) => x.far - y.far);
      if (pairs.length && pairs[0].far < most) put(own, pairs[0].i, model, pairs[0].tip, done);
    }
    const [floor] = lowest(clip, model, head.there, row);
    for (let round = 0; round < 12; round++) {
      const [y, i] = lowest(clip, own, head.here.filter(v => !done.has(v)), row);
      if (!(y < Math.min(floor, 0) - gap)) break;
      const tip = nearest(head.there, v => away(i, v));
      if (away(i, tip) > most) break;
      put(own, i, model, tip, done);
    }
  }
  if (!done.size) return;
  own.position.needsUpdate = true;
  own.skin.needsUpdate = true;
}

const place = ({ position }: ReturnType<typeof surface>, i: number): [number, number, number] => [position.getX(i), position.getY(i), position.getZ(i)];

/** Puts a vertex, and those that share its place, onto one of the nearest level. */
function put(own: ReturnType<typeof surface>, vertex: number, model: ReturnType<typeof surface>, tip: number, done: Set<number>): void {
  const { position, part, skin } = own,
    at = place(own, vertex),
    joint = part.getX(vertex),
    goal = place(model, tip);
  for (let i = 0; i < position.count; i++) {
    if (Math.hypot(position.getX(i) - at[0], position.getY(i) - at[1], position.getZ(i) - at[2]) > 2e-4) continue;
    done.add(i);
    position.setXYZ(i, ...goal);
    // The whole part of w is a mark of the vertex itself.
    if (part.getX(i) === joint) skin.setXYZW(i, model.skin.getX(tip), model.skin.getY(tip), model.skin.getZ(tip), Math.floor(skin.getW(i)) + (model.skin.getW(tip) % 1));
  }
}

/** Height of the lowest of some vertices in one atlas row, and which one it is. */
function lowest(clip: CrowdClip, { position, part, skin }: ReturnType<typeof surface>, vertices: readonly number[], row: number): [number, number] {
  const count = clip.parts.length,
    pose = new Float32Array(count * 16),
    m = new Float32Array(16);
  premultiplyRow(clip.matrices, pose, clip.binds!, row * count * 16, count, 0);
  let low = Infinity,
    at = -1;
  for (const i of vertices) {
    skinnedVertexMatrix(clip, row * count * 16, part as never, skin as never, i, m, pose, 1);
    const y = m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13];
    if (y < low) [low, at] = [y, i];
  }
  return [low, at];
}

/** Gives soles, palms, knees and hair the reach they have on the nearest level, each vertex moved by `nudge` at most: a shoe that is some
 * millimetres longer touches the road earlier in a fall and slides further. */
export function matchReach(geometry: BufferGeometry, near: BufferGeometry, joints: number): void {
  const [model, own] = [surface(near), surface(geometry)],
    there = outline(model, joints),
    { position, part, outer } = own,
    places = new Map<string, number[]>();
  for (let i = 0; i < position.count; i++) {
    const key = place(own, i).map(v => Math.round(v * 5000)).join();
    places.set(key, [...(places.get(key) ?? []), i]);
  }
  // Vertices at one place stay together: where each group is and may go, and the joints whose outline it is part of.
  const groups = [...places.values()].map(ids => ({ ids, home: new Vector3(...place(own, ids[0])), at: new Vector3(...place(own, ids[0])), of: new Set(ids.filter(outer).map(i => part.getX(i))), set: false }));
  for (let joint = 0; joint < joints; joint++) {
    const mine = groups.filter(g => g.of.has(joint));
    if (!mine.length) continue;
    for (let k = 0; k < directions.length; k++) {
      const tip = there.tips[joint * directions.length + k];
      if (tip < 0) continue;
      const goal = new Vector3(...place(model, tip)),
        close = mine.filter(g => !g.set && g.home.distanceTo(goal) < nudge).sort((x, y) => x.home.distanceTo(goal) - y.home.distanceTo(goal))[0];
      if (!close) continue;
      close.at.copy(goal);
      close.set = true;
    }
    for (const [k, d] of directions.entries()) {
      const reach = there.reach[joint * directions.length + k],
        way = new Vector3(...d);
      if (Number.isFinite(reach)) for (const g of mine) g.at.addScaledVector(way, Math.min(0, reach - g.at.dot(way)));
    }
  }
  for (const { ids, home, at } of groups) {
    at.sub(home).clampLength(0, nudge).add(home);
    for (const i of ids) position.setXYZ(i, at.x, at.y, at.z);
  }
  position.needsUpdate = true;
}

/** How far the surface of each joint reaches in every direction, and the vertex that does. */
function outline({ position, part, outer }: ReturnType<typeof surface>, joints: number) {
  const reach = new Float32Array(joints * directions.length).fill(-Infinity),
    tips = new Int32Array(reach.length).fill(-1);
  for (let i = 0; i < position.count; i++) {
    if (!outer(i)) continue;
    const slot = part.getX(i) * directions.length;
    for (const [k, [a, b, c]] of directions.entries()) {
      const h = a * position.getX(i) + b * position.getY(i) + c * position.getZ(i);
      if (h > reach[slot + k]) [reach[slot + k], tips[slot + k]] = [h, i];
    }
  }
  return { reach, tips };
}
