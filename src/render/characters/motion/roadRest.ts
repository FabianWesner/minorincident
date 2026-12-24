import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { layDown } from './layDown';
import { ease } from './pose';
import { contact, hair, roadBody, type ClothLayer, type RoadBody } from './roadBody';

export type { ClothLayer } from './roadBody';

/**
 * Whatever a figure wears on its head or back, a dead body lies on its trunk. This pass measures trunk, head and limbs of every
 * lying pose against the road. Where one of them hangs in the air it lays the trunk down flat, lets the neck give way to the hair
 * and drops the limbs joint by joint (layDown.ts); a pose that already rests stays as it is. The fall takes the difference on
 * while the spine comes down, and a rise loses it again. Runs once per loaded bake, after all other falls.
 */
const last = framesPerClip - 1;
const falls = ['die', 'knockdown', 'flung', 'death-back', 'death-side', 'death-crumple', 'infection-collapse'];
const rises = ['get-up', 'infection-rise'];
/** How far (rad) an arm may leave the way between the rows before and after it. */
const flick = 0.45;
const none = new Quaternion();

type Turns = Map<string, Quaternion>;
/** One row on its way down: its height, its limbs, and how far each of them bends aside to stay out of the road. */
type Descent = { f: number; height: number; posed: Turns; away: Quaternion[] };

export function restOnRoad(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, names: readonly string[], cloth?: ClothLayer, even = false): void {
  if (!clip.binds || ['hip', 'torso', 'head', 'footL', 'handL'].some(name => !clip.parts.includes(name))) return;
  const body = roadBody(clip, matrices, geometry, cloth),
    { rig, hip, store, ground, flatten, reach, steepest } = body,
    size = clip.parts.length * 16,
    turnsToRest = resting(body, matrices, size);
  // Whoever goes on all fours by nature has nowhere to fall from.
  rig.rest();
  hip.updateMatrixWorld(true);
  const alreadyDown = reach('hip', 'head').normalize().y < 0.77;
  for (const name of [...falls, ...rises]) {
    const first = names.indexOf(name) * framesPerClip,
      rising = rises.includes(name),
      down = first + (rising ? 0 : last);
    if (first < 0) continue;
    body.at(down);
    if (alreadyDown) {
      sinkDown(body, matrices, size, first, rising);
      continue;
    }
    rig.load(down);
    const spine = reach('hip', 'head'),
      thighs = steepest(),
      turns = turnsToRest(down);
    if (!turns) continue;
    if (rising) calm(body, first);
    // Each row takes on as much of it as its spine and its thighs have come down.
    const fallen = Array.from({ length: framesPerClip }, (_, f) => {
      rig.load(first + f);
      return (1 - ease(0.2, 1.1, reach('hip', 'head').angleTo(spine))) * (1 - ease(0.15, 0.7, steepest() - thighs));
    });
    const { whole, arms } = shares(fallen, rising);
    const rows = descend(body, first, turns, whole, arms);
    evenOut(rows);
    const limbs = bending(body);
    const bend = ({ f, posed, away }: Descent) => {
      body.at(first + f);
      rig.load(first + f);
      for (const [j, joint] of limbs.entries()) rig.nodes.get(joint)!.quaternion.copy(away[j]).multiply(posed.get(joint)!);
      hip.updateMatrixWorld(true);
    };
    const lift = (row: Descent) => {
      bend(row);
      return Math.max(0, row.height - ground(hair * whole[row.f]));
    };
    const lifts = even && !rising ? spread(rows.map(lift)) : undefined;
    for (const [i, row] of rows.entries()) {
      const own = lift(row);
      hip.position.y += lifts ? lifts[i] : own;
      store();
      flatten();
    }
  }
}

/** A shoe or a knee that props the body up for one row lifts the rows around it too: it sinks evenly instead of hopping (`evenFalls`). */
function spread(lifts: number[]): number[] {
  let even = lifts;
  for (let round = 0; round < 4; round++) even = even.map((v, i) => Math.max(v, ((even[i - 1] ?? v) + 2 * v + (even[i + 1] ?? v)) / 4));
  return even;
}

/** The joints of all limbs. */
function bending({ limbs }: Pick<RoadBody, 'limbs'>): string[] {
  return limbs.flatMap(({ names }) => names);
}

/** A body on all fours does not rear up and topple like a standing one: arms and legs give way and it sinks onto its belly. */
function sinkDown(body: RoadBody, matrices: Float32Array, size: number, first: number, rising: boolean): void {
  const { rig, hip, joints, limbs, level, reach, store, ground, flatten } = body,
    placed = () => ({ pose: rig.pose(joints), at: hip.position.clone() });
  rig.load(first + (rising ? 0 : last));
  const limp = rig.pose(joints.filter(name => /^(arm|foreArm|hand|leg|shin|foot)/.test(name)));
  const from = rising ? last : 0,
    stance = matrices.slice((first + from) * size, (first + from + 1) * size);
  rig.load(first + from);
  const start = placed();
  // Each death leaves the limbs a little differently, as its authored end does.
  rig.blend(limp, 0.45);
  layDown(body, true);
  const end = placed();
  matrices.set(stance, (first + from) * size);
  rig.load(first + from);
  const outward = sweeps(body, start.pose, end.pose);
  for (let f = 0; f <= last; f++) {
    if (f === from) continue;
    const t = f / last,
      w = rising ? 1 - ease(0.15, 0.9, t) : ease(0, 0.6, t);
    body.at(first + f);
    rig.load(first + from);
    rig.blend(start.pose, 1);
    rig.blend(end.pose, w);
    for (const [joint, out] of outward) {
      rig.nodes.get(joint)!.quaternion.copy(start.pose.get(joint)!).slerp(out, ease(0, 0.6, w)).slerp(end.pose.get(joint)!, ease(0.3, 1, w));
    }
    hip.position.lerpVectors(start.at, end.at, w);
    hip.updateMatrixWorld(true);
    // They slide over the road while the chest comes down between them.
    for (const { names, parts } of limbs) if (outward.has(names[0])) level(names[0], reach(names[0], names[2]), parts.flat(), parts[2], 0.9, 0);
    hip.position.y += Math.max(0, contact - ground(hair));
    store();
    flatten();
  }
}

/** Arms that end up behind him sweep there out to the side. Straight down under the chest they pushed the whole body off the road.
 * Returns the upper arms at the widest point of that way; `from` is loaded. */
function sweeps({ rig, hip, reach, swing }: RoadBody, from: Turns, to: Turns): Turns {
  const out: Turns = new Map();
  for (const [side, z] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const arm = 'arm' + side,
      ahead = () => reach(arm, 'hand' + side).normalize();
    rig.blend(to, 1);
    hip.updateMatrixWorld(true);
    const goal = ahead();
    rig.blend(from, 1);
    hip.updateMatrixWorld(true);
    const way = ahead();
    if (way.x * goal.x + way.z * goal.z > 0) continue;
    const aside = new Vector3(0.1, 0, z).normalize();
    swing(arm, way.clone().cross(aside).normalize(), way.angleTo(aside));
    out.set(arm, rig.nodes.get(arm)!.quaternion.clone());
  }
  rig.blend(from, 1);
  hip.updateMatrixWorld(true);
  return out;
}

/** An arm that flicks aside in the first row of a rise goes straight on instead. */
function calm({ rig, ...body }: RoadBody, first: number): void {
  const arms = bending(body).filter(joint => /^(arm|foreArm)/.test(joint)),
    [before, now, after] = [0, 1, 2].map(f => {
      rig.load(first + f);
      return rig.pose(arms);
    });
  const middle = new Map(arms.map(joint => [joint, before.get(joint)!.clone().slerp(after.get(joint)!, 0.5)]));
  if (!arms.some(joint => middle.get(joint)!.angleTo(now.get(joint)!) > Math.max(flick, before.get(joint)!.angleTo(after.get(joint)!)))) return;
  rig.load(first + 1);
  rig.blend(middle, 1);
  rig.store(first + 1);
}

/** How each joint turns to bring the loaded row `frame` to rest. None if it lies already. */
function resting(body: RoadBody, matrices: Float32Array, size: number): (frame: number) => Turns | undefined {
  const { rig, joints } = body;
  // Several clips end in the same pose, or start from it.
  const solved: { row: Float32Array; turns: Turns | undefined }[] = [];
  return frame => {
    const kept = matrices.slice(frame * size, (frame + 1) * size),
      known = solved.find(({ row }) => samePose(row, kept));
    if (known) return known.turns;
    const before = rig.pose(joints);
    const turns = layDown(body) ? new Map(joints.map(joint => [joint, rig.nodes.get(joint)!.quaternion.clone().multiply(before.get(joint)!.invert())])) : undefined;
    solved.push({ row: kept, turns });
    matrices.set(kept, frame * size);
    return turns;
  };
}

/** Bring the rows down by their shares, as far as the trunk goes, and see where the limbs have to bend aside. */
function descend(body: RoadBody, first: number, turns: Turns, whole: number[], arms: number[]): Descent[] {
  const { rig, hip, trunk, store, lowest, ground, clear } = body,
    limbs = bending(body),
    spin = new Quaternion();
  const rows: Descent[] = [];
  for (let f = 0; f <= last; f++) {
    const w = whole[f];
    if (!w && !arms[f]) continue;
    body.at(first + f);
    rig.load(first + f);
    const held = Math.max(-0.01, ground(hair * w)),
      above = lowest(trunk);
    for (const [joint, by] of turns) {
      spin.identity().slerp(by, /^(arm|foreArm|hand)/.test(joint) ? arms[f] : w);
      rig.nodes.get(joint)!.quaternion.premultiply(spin);
    }
    hip.updateMatrixWorld(true);
    hip.position.y += above + (contact - above) * w - lowest(trunk);
    hip.updateMatrixWorld(true);
    const posed = rig.pose(limbs);
    clear();
    const away = limbs.map(joint => rig.nodes.get(joint)!.quaternion.clone().multiply(spin.copy(posed.get(joint)!).invert()));
    rows.push({ f, height: held + (contact - held) * w, posed, away });
    store();
  }
  return rows;
}

function samePose(a: Float32Array, b: Float32Array): boolean {
  return a.every((v, i) => i % 16 > 11 || Math.abs(v - b[i]) < 0.002);
}

/** How much of the way to rest each row takes on, for the body and for the arms, from how far it has `fallen`. */
function shares(fallen: number[], rising: boolean): { whole: number[]; arms: number[] } {
  const share = [...fallen];
  share[rising ? 0 : last] = 1;
  for (let i = 1; i <= last; i++)
    if (rising) share[i] = Math.min(share[i], share[i - 1]);
    else share[last - i] = Math.min(share[last - i], share[last - i + 1]);
  const soften = (row: number[]) => row.map((v, f) => (f && f < last ? (row[f - 1] + 2 * v + row[f + 1]) / 4 : v));
  let whole = share;
  for (let round = 0; round < (rising ? 8 : 3); round++) whole = soften(whole);
  // In a rise an arm is back in its place first and bears.
  if (rising) return { whole, arms: whole.map(v => v ** 3) };
  // In a fall it has further to go, and nothing keeps it from starting while the body still falls.
  let arms = whole;
  for (let round = 0; round < 36; round++) arms = soften(arms).map((v, f) => Math.max(v, whole[f]));
  return { whole, arms };
}

/** The way out of the road differs from row to row: a limb does not leap aside for a single row, and what remains is spread. */
function evenOut(rows: Descent[]): void {
  for (const j of rows[0]?.away.keys() ?? []) {
    const angle = rows.map(row => row.away[j].angleTo(none));
    for (let i = 1; i < rows.length - 1; i++) {
      const most = Math.max(angle[i - 1], angle[i + 1]) + 0.15;
      if (angle[i] > most) rows[i].away[j].slerp(none, 1 - most / angle[i]);
    }
  }
  const between = new Quaternion();
  for (let round = 0; round < 4; round++) {
    const old = rows.map(row => row.away.map(q => q.clone()));
    for (let i = 1; i < rows.length - 1; i++)
      for (const [j, q] of rows[i].away.entries()) q.slerp(between.copy(old[i - 1][j]).slerp(old[i + 1][j], 0.5), 0.5);
  }
}
