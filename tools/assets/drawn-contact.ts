import { readFileSync, writeFileSync } from 'node:fs';
import { Box3, Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../src/render/assets/crowd';
import { framesPerClip } from '../../src/render/characters/crowdClipNames';
import { premultiplyRow, skinnedVertexMatrix } from '../../src/render/characters/skinnedCrowd';
import { armRest, keyed, solveArm, stanceWrist, type Key } from '../../src/render/characters/knuckleArms';

/** Falls that keep some part of the body on the floor. The runtime blends `death-*` into a pose it lays out itself. */
const supported = /^(die|death-(back|side|crumple)|knockdown|get-up|crawl|infection-(stagger|collapse|rise))$/;
const ease = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The sampler settles falls on the hidden donor body. Settle them on the drawn one. */
export function settleFalls(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[]): void {
  const P = clip.parts.length,
    rows = clip.matrices as Float32Array,
    pose = new Float32Array(P * 16),
    out = new Float32Array(16);
  const { position, _part_index: part, _vein: cover, _skin: skin } = geometry.attributes;
  const lowest = (frame: number) => {
    premultiplyRow(rows, pose, clip.binds!, frame * P * 16, P, 0);
    let low = Infinity;
    for (let i = 0; i < position.count; i++) {
      if (cover && cover.getX(i) >= 1024) continue;
      const m = skinnedVertexMatrix(clip, 0, part as never, skin as never, i, out, pose);
      low = Math.min(low, m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13]);
    }
    return low;
  };
  for (const [index, name] of names.entries()) {
    const flung = name === 'flung';
    if (!flung && !supported.test(name)) continue;
    const first = index * framesPerClip,
      gaps = Array.from({ length: framesPerClip }, (_, f) => lowest(first + f));
    for (let f = 0; f < framesPerClip; f++) {
      // A flung body leaves the floor. Give back only the height it would still have at rest.
      const t = f / (framesPerClip - 1),
        lift = flung ? Math.min(gaps[f], gaps[framesPerClip - 1] * ease(0.1, 0.75, t)) : gaps[f];
      for (let p = 0; p < P; p++) if (clip.parts[p] !== 'root') rows[((first + f) * P + p) * 16 + 13] -= lift;
    }
  }
}

type Pose = { target: Vector3; lift: number };
/** Metres a fist travels on the floor in each knuckle gait (stride times the share of the cycle it stands). */
const gaits: Record<string, number> = {
  walk: 0.42,
  shamble: 0.36,
  run: 0.78,
  'infected-run': 0.72,
  'infected-frail': 0.72,
  'infected-lurch': 0.8,
  'infected-sprint': 0.86,
  crawl: 0.42,
};
const planted = () => new Vector3(stanceWrist.x, stanceWrist.y, stanceWrist.z);
/** A fist on the floor moving back for most of the cycle, then swinging forward. */
function step(u: number, travel: number, side: number): Vector3 {
  const duty = 0.62,
    s = (u - duty) / (1 - duty),
    x = u < duty ? 0.5 - u / duty : -0.5 + s * s * (3 - 2 * s);
  return new Vector3(0.4 + travel * x, stanceWrist.y + (u < duty ? 0 : 0.2 * Math.sin(Math.PI * s)), side * stanceWrist.z);
}
/** The right fist cocks during the windup and comes down on the hit. */
const cocked: readonly Key[] = [
  [0, stanceWrist.x, stanceWrist.y, stanceWrist.z],
  [0.6, 0.36, 1.3, 0.8],
  [1, 0.28, 1.42, 0.78],
];
const strike: readonly Key[] = [
  [0, 0.28, 1.42, 0.78],
  [0.34, 0.92, 0.3, 0.42],
  [0.55, 0.92, 0.3, 0.42],
  [1, stanceWrist.x, stanceWrist.y, stanceWrist.z],
];

/**
 * The falls and the crawl of a knuckle walker, posed from its own stance: the biped donor's end in a handstand or one shared
 * face-down pose. Angles are about the hip: `pitch` raises the chest, `roll` tips it onto a side, `legs` swings them forward.
 */
const falls: Record<string, { rear: number; pitch: number; roll: number; legs: number; arms: [number, number][] }> = {
  'death-back': { rear: 0.45, pitch: 2.25, roll: 0, legs: -0.75, arms: [[-0.1, 0.8], [0.25, 0.75]] },
  'death-side': { rear: 0.1, pitch: -0.1, roll: 1.42, legs: 0.2, arms: [[0.75, 0.15], [0.45, 0.1]] },
  'death-crumple': { rear: 0, pitch: -0.5, roll: 0, legs: -0.8, arms: [[0.55, 0.62], [0.75, 0.3]] },
  die: { rear: 0.2, pitch: -0.25, roll: -1.2, legs: 0.35, arms: [[0.35, 0.1], [0.8, 0.2]] },
};

/**
 * A knuckle walker stands, walks and falls on its fists. Every sampled clip gets its arms solved from the shoulder to a
 * fist on the floor (or on the path of its strike), so no hand hovers, sinks or snaps with the donor's biped swing.
 */
export function settleKnuckles(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[]): void {
  const P = clip.parts.length,
    rows = clip.matrices as Float32Array,
    pose = new Float32Array(P * 16),
    out = new Float32Array(16);
  const { position, _part_index: part, _vein: cover, _skin: skin } = geometry.attributes;
  const rest = clip.parts.map((_, p) => new Matrix4().fromArray(clip.binds as unknown as number[], p * 16).invert());
  const at = (name: string) => clip.parts.indexOf(name);
  const arms = ([['L', -1], ['R', 1]] as const).map(([side, sign]) => {
    const chain = [at('arm' + side), at('foreArm' + side), at('hand' + side)];
    return {
      sign,
      chain,
      socket: at('weaponSocket' + side),
      rest: armRest(sign, rest[chain[0]], rest[chain[1]], rest[chain[2]]),
    };
  });
  const armParts = new Set(arms.flatMap(a => [...a.chain, a.socket]));
  const solved: [Matrix4, Matrix4, Matrix4] = [new Matrix4(), new Matrix4(), new Matrix4()],
    matrix = new Matrix4(),
    local = new Matrix4();
  const reach = (frame: number, arm: (typeof arms)[number], { target, lift }: Pose) => {
    const shoulder = new Vector3().fromArray(rows, (frame + arm.chain[0]) * 16 + 12);
    solveArm(arm.rest, shoulder, target, lift, solved);
    if (arm.socket >= 0) {
      matrix.fromArray(rows, (frame + arm.chain[2]) * 16).invert();
      local.fromArray(rows, (frame + arm.socket) * 16).premultiply(matrix).premultiply(solved[2]);
      rows.set(local.elements, (frame + arm.socket) * 16);
    }
    arm.chain.forEach((p, i) => rows.set(solved[i].elements, (frame + p) * 16));
  };
  /** Height of the lowest drawn vertex outside the arms. */
  const bodyLow = (frame: number) => {
    premultiplyRow(rows, pose, clip.binds!, frame * 16, P, 0);
    let low = Infinity;
    for (let i = 0; i < position.count; i++) {
      if ((cover && cover.getX(i) >= 1024) || armParts.has(part.getX(i))) continue;
      const m = skinnedVertexMatrix(clip, 0, part as never, skin as never, i, out, pose);
      low = Math.min(low, m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13]);
    }
    return low;
  };
  const about = (joint: Vector3, turn: Matrix4) =>
    new Matrix4()
      .makeTranslation(joint.x, joint.y, joint.z)
      .multiply(turn)
      .multiply(new Matrix4().makeTranslation(-joint.x, -joint.y, -joint.z));
  /** Rest pose moved as a whole about the hip, the legs then swung about their own roots. */
  const posed = (frame: number, pitch: number, roll: number, legs: number) => {
    const hip = new Vector3().setFromMatrixPosition(rest[at('hip')]),
      body = about(hip, new Matrix4().makeRotationX(roll).multiply(new Matrix4().makeRotationZ(pitch)));
    for (let p = 0; p < P; p++) if (clip.parts[p] !== 'root') rows.set(matrix.multiplyMatrices(body, rest[p]).elements, (frame + p) * 16);
    for (const side of ['L', 'R']) {
      const root = at('leg' + side);
      const joint = new Vector3().fromArray(rows, (frame + root) * 16 + 12),
        swing = about(joint, new Matrix4().makeRotationZ(legs));
      for (const name of ['leg', 'shin', 'foot']) {
        const p = at(name + side);
        matrix.fromArray(rows, (frame + p) * 16).premultiply(swing);
        rows.set(matrix.elements, (frame + p) * 16);
      }
    }
    const drop = -bodyLow(frame / P);
    for (let p = 0; p < P; p++) if (clip.parts[p] !== 'root') rows[(frame + p) * 16 + 13] += drop;
  };
  const smooth = (t: number) => ease(0, 1, t);
  for (const [index, name] of names.entries()) {
    if (/^(npc-|civ-|dog-|zebra-|ally-|parcel-|infection-)/.test(name)) continue;
    for (let f = 0; f < framesPerClip; f++) {
      const frame = (index * framesPerClip + f) * P,
        t = f / (framesPerClip - 1);
      const fall = falls[name];
      if (fall) {
        const rear = fall.rear * Math.sin(Math.PI * Math.min(1, t / 0.45)),
          s = smooth((t - 0.12) / 0.7);
        posed(frame, rear + fall.pitch * s, fall.roll * s, fall.legs * s);
      } else if (name === 'crawl') {
        const sway = Math.sin(t * Math.PI * 2);
        posed(frame, -0.42 + 0.04 * Math.abs(sway), 0.08 * sway, -1.15);
      }
      for (const [i, arm] of arms.entries()) {
        const shoulder = new Vector3().fromArray(rows, (frame + arm.chain[0]) * 16 + 12),
          drawn = new Vector3().fromArray(rows, (frame + arm.chain[2]) * 16 + 12);
        let goal: Pose = { target: planted().setZ(arm.sign * stanceWrist.z), lift: 0 };
        if (fall) {
          const [ahead, out_] = fall.arms[i],
            end = new Vector3(shoulder.x + ahead, 0.22, shoulder.z + arm.sign * out_);
          goal = { target: goal.target.lerp(end, smooth((t - 0.12) / 0.7)), lift: 0 };
        } else if (name in gaits) {
          goal.target = step((t + i * 0.5) % 1, gaits[name], arm.sign);
        } else if ((name === 'windup' || name === 'swing') && arm.sign > 0) {
          keyed(name === 'windup' ? cocked : strike, t, 1, goal.target);
          goal.lift = Math.max(0, Math.min(1, (goal.target.y - 0.4) / 0.8));
        } else if (name === 'knockdown' || name === 'flung' || name === 'get-up') {
          // The donor's own arms take over once it is off its knuckles, and hand back as it stands up.
          const w = name === 'get-up' ? 1 - ease(0.6, 0.95, t) : ease(0, name === 'flung' ? 0.6 : 0.5, t);
          drawn.y = Math.max(drawn.y, 0.22);
          goal = { target: goal.target.lerp(drawn, w), lift: w };
        }
        reach(frame, arm, goal);
      }
    }
  }
}

/** Box of each drawn shoe in its foot's bind frame, as `soleBounds` stores it. */
export function drawnSoles(clip: CrowdClip, geometry: BufferGeometry): number[][] {
  const { position, _part_index: index, _vein: cover } = geometry.attributes,
    p = new Vector3();
  return ['footL', 'footR'].map(name => {
    const part = clip.parts.indexOf(name),
      bind = new Matrix4().fromArray(clip.binds as unknown as number[], part * 16),
      box = new Box3();
    for (let i = 0; i < position.count; i++)
      if (index.getX(i) === part && !(cover && cover.getX(i) >= 1024)) box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(bind));
    return [...box.min.toArray(), ...box.max.toArray()];
  });
}

/** Rewrite the root's `soleBounds` without touching the binary chunk. */
export function declareSoles(path: string, soles: number[][]): void {
  const glb = readFileSync(path),
    length = glb.readUInt32LE(12),
    json = JSON.parse(glb.toString('utf8', 20, 20 + length));
  const root = json.nodes.find((node: { name: string }) => node.name === 'root');
  root.extras.soleBounds = soles;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const out = Buffer.concat([glb.subarray(0, 20), text, glb.subarray(20 + length)]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12);
  writeFileSync(path, out);
}
