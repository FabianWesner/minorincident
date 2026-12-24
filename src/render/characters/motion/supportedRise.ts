import { MathUtils, Vector3, type BufferGeometry, Quaternion } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip, infectedClips } from '../crowdClipNames';
import type { LimbIK } from '../LimbIK';
import { bearOnCloth, lowestVertex } from '../fallGround';
import { crawlHulls, palmHulls } from '../handHull';
import { lowerPalms } from './lowerPalms';
import { restOnRoad } from './roadRest';
import { chain, contact, jointPoints, lowest } from './packFalls';
import type { AssetViewTraits } from '../../../assets/viewTraits';
import { poseAlphaSpecials } from './alphaSpecials';
import { shiftWeight } from './weightShift';
import { clothLayer, layPanel, sinkSkirt } from './apron';
import { settleLimbs } from './fallSettle';
import { ease } from './pose';
import { puppet, type Rig } from './slightAlpha';
import { figure, turn, type Body, type Shape } from './turnoutPoses';

/**
 * Up from the back, for every human figure: the row keeps the lying pose it starts in and the stance it ends in, and in
 * between something always carries the weight. Both palms go down behind the hips and push the back off the road, the shoes
 * are drawn in along the ground, the seat rocks forward over them while the right palm still bears, then the legs extend
 * with the hands on the thighs. Solved per body once at load, so short arms and thick legs find their own way.
 */
const last = framesPerClip - 1;
const seatJoints = ['hip', 'torso', 'head', 'legL', 'legR'];

/** t; pelvis pitch, roll and yaw; chest pitch and yaw; head pitch; how far the seat has come forward over the shoes; its height
 * between the road (0) and standing (1). Pitch is positive leaning back. */
type Key = readonly [t: number, pitch: number, roll: number, yaw: number, chest: number, twist: number, nod: number, over: number, height: number];
const keys: readonly Key[] = [
  [0, 1.3, 0, 0, -0.1, 0, -0.35, 0, 0],
  [0.12, 1.02, -0.04, 0.03, -0.32, 0.05, -0.42, 0, 0],
  [0.27, 0.38, 0.05, -0.02, -0.2, 0, -0.12, 0, 0],
  [0.34, 0.02, 0.17, -0.12, -0.3, -0.08, 0, 0.1, 0.01],
  [0.44, -0.42, 0.24, -0.16, -0.46, -0.12, 0.34, 0.52, 0.1],
  [0.54, -0.58, 0.18, -0.1, -0.44, -0.06, 0.54, 0.84, 0.26],
  [0.66, -0.4, 0.04, -0.02, -0.3, 0, 0.42, 0.97, 0.56],
  [0.8, -0.18, -0.02, 0, -0.16, 0, 0.2, 1, 0.85],
  [1, 0, 0, 0, 0, 0, 0, 1, 1],
];
/** Monotone cubic through the keys: he never stops at one. */
function keyed(t: number): number[] {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
  const a = keys[i],
    b = keys[i + 1],
    span = b[0] - a[0],
    u = (t - a[0]) / span;
  const slope = (k: number, c: number) => {
    if (!k || k === keys.length - 1) return 0;
    const before = (keys[k][c] - keys[k - 1][c]) / (keys[k][0] - keys[k - 1][0]),
      after = (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return a.map(
    (v, c) => v * (1 + 2 * u) * (1 - u) ** 2 + b[c] * u * u * (3 - 2 * u) + span * (slope(i, c) * u * (1 - u) ** 2 - slope(i + 1, c) * u * u * (1 - u)),
  );
}

const forward = new Vector3(1, 0, 0),
  fist = new Quaternion(),
  goal = new Vector3(),
  pole = new Vector3(),
  sides = ['L', 'R'] as const;
type Grips = ReturnType<typeof grips>;

/** Where the ends of all limbs are, how they face and which way each limb bends. */
function grips(rig: Rig) {
  const bend = (kind: 'arm' | 'leg', s: string) => {
    const [a, b, c] = chain(kind, s).map(rig.at),
      line = c.sub(a).normalize(),
      out = b.sub(a);
    return out.addScaledVector(line, -out.dot(line)).normalize();
  };
  return sides.map(s => ({
    foot: rig.at('foot' + s),
    sole: rig.facing('foot' + s),
    knee: bend('leg', s),
    hand: rig.at('hand' + s),
    palm: rig.facing('hand' + s),
    elbow: bend('arm', s),
  }));
}

/** Lowest drawn point of a hand or shoe. Some rigs draw the whole hand on the forearm joint. */
function drawn(body: Body, name: string): number {
  const own = body.lowest(name);
  return Number.isFinite(own) ? own : Math.min(body.lowest(name.replace('hand', 'foreArm').replace('foot', 'shin')), body.rig.at(name).y);
}
/** Bring the end of a limb onto the road (`bears`: 0 leaves it at `at`), `lift` above it. */
function plant(body: Body, limb: LimbIK, name: string, at: Vector3, bendTo: Vector3, facing: Quaternion, lift: number, bears: number): void {
  for (let pass = 0; pass < 2; pass++) {
    limb.solve(at, bendTo, facing, 1, true);
    at.y += (contact + lift - drawn(body, name)) * bears;
  }
  limb.solve(at, bendTo, facing, 1, true);
}

/** Palms on the road behind the hips; the left one leaves it first, then both press on the thighs just above the knee. */
function pushUp(body: Body, t: number, start: Grips, palms: { at: Vector3; facing: Quaternion }[], size: number, fists: boolean): void {
  const { rig } = body,
    rest = ease(0.72, 0.92, t),
    down = ease(0.02, fists ? 0.22 : 0.15, t);
  for (const [i, limb] of rig.arms.entries()) {
    const s = sides[i],
      k = i ? 1 : -1,
      { hand, palm, elbow } = start[i],
      leave = i ? ease(0.54, 0.68, t) : ease(0.3, 0.43, t),
      top = rig.at('leg' + s),
      knee = rig.at('shin' + s),
      along = knee.clone().sub(top),
      thigh = along.length();
    along.normalize();
    const press = top.lerp(knee, 0.82).add(new Vector3(-along.y * 0.3 * thigh, Math.abs(along.x) * 0.3 * thigh, k * 0.04));
    const at = hand.clone().lerp(palms[i].at, down).lerp(press, leave),
      facing = palm
        .clone()
        .slerp(palms[i].facing, down)
        .slerp(turn(0, -k * 0.2, 1.2 + Math.atan2(along.y, along.x)), leave);
    pole.copy(elbow).lerp(new Vector3(-1, 0.25, k * 0.5), down);
    // A great fist swings its elbow out and round: straight through, the whole forearm turned over within a frame.
    if (fists) pole.z += k * 1.6 * Math.sin(Math.PI * down);
    pole.normalize();
    const joints = chain('arm', s).map(name => rig.nodes.get(name)!),
      free = joints.map(node => node.quaternion.clone());
    if (fists) {
      // A great fist bears on its knuckles, in line with the forearm: turned flat it would fold in at the wrist.
      const wrist = rig.nodes.get('hand' + s)!.quaternion;
      for (let pass = 0; pass < 3; pass++) {
        limb.solve(at, pole, facing, 1, true);
        facing.copy(rig.facing('foreArm' + s)).multiply(fist);
      }
      wrist.copy(fist);
    }
    if (leave < 1) plant(body, limb, 'hand' + s, at, pole, facing, 0.12 * size * Math.sin(Math.PI * leave), 1 - leave);
    else limb.solve(at, pole, facing, 1, true);
    for (const [j, node] of joints.entries()) node.quaternion.slerp(free[j], rest);
    body.refresh();
  }
}

/** The free course of trunk and arms between lying and standing. */
function carry(body: Body, t: number, lying: Shape, standing: Shape, [, pitch, roll, yaw, chest, twist, nod]: number[], done: number): void {
  const { nodes } = body.rig,
    course: Record<string, Quaternion> = { hip: turn(roll, yaw, pitch), torso: turn(0, twist, chest), head: turn(0, -twist - yaw, nod) };
  body.set(standing);
  for (const [name, q] of Object.entries(course))
    nodes.get(name)!.quaternion.copy(lying.get(name)!.q).slerp(q, ease(0, 0.2, t)).slerp(standing.get(name)!.q, done);
  for (const name of sides.flatMap(s => chain('arm', s)))
    nodes.get(name)!.quaternion.copy(lying.get(name)!.q).slerp(standing.get(name)!.q, ease(0.5, 0.94, t));
}

export function poseSupportedRise(clip: CrowdClip, matrices: Float32Array, points: number[][], names: readonly string[], kneeFold = 0, sitBack = 0.66, drawnOn?: BufferGeometry): void {
  const first = names.indexOf('get-up') * framesPerClip;
  if (first < 0) return;
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points),
    hip = rig.nodes.get('hip')!,
    ground = (joints: Iterable<string>) => {
      hip.position.y += contact - lowest(body, joints);
      body.refresh();
    };
  // Where cloth is soft over the hip, the skin itself says what touches the road: its rigid parts reach far below it.
  const skin = drawnOn && [new Set(['hip', 'torso', 'legL', 'legR'].map(name => clip.parts.indexOf(name))), undefined].map(set => lowestVertex({ ...clip, matrices }, drawnOn, set));
  const sink = (f: number, seated: boolean) => {
    rig.store(first + f);
    return contact - skin![seated ? 0 : 1](first + f);
  };
  rig.load(first);
  ground(rig.nodes.keys());
  const lying = body.shape(),
    start = grips(rig),
    laid = rig.at('hip');
  rig.load(first + last);
  // A body that never stands has its own way up.
  if (rig.at('head').sub(rig.at('hip')).normalize().y < 0.35) return;
  const standing = body.shape(),
    stand = grips(rig),
    tall = rig.at('hip'),
    [thigh, shin] = [rig.at('legL').distanceTo(rig.at('shinL')), rig.at('shinL').distanceTo(rig.at('footL'))],
    arm = rig.at('armL').distanceTo(rig.at('foreArmL')) + rig.at('foreArmL').distanceTo(rig.at('handL')),
    size = thigh + shin,
    fold = Math.max(kneeFold, 38) * MathUtils.DEG2RAD;
  // A thick or uneven leg folds only so far: the seat rises rather than turning the knee over.
  const folded = Math.max(Math.abs(thigh - shin) + 0.03, Math.sqrt(thigh ** 2 + shin ** 2 - 2 * thigh * shin * Math.cos(fold))),
    seat = Math.min(laid.x, (stand[0].foot.x + stand[1].foot.x) / 2 - sitBack * size);
  // Beside and a little behind the seat, fingers turned outwards.
  const palms = sides.map((s, i) => {
    const k = i ? 1 : -1;
    return { at: new Vector3(seat - 0.42 * arm, 0.1, laid.z + k * (Math.abs(rig.at('arm' + s).z) + 0.16 * arm)), facing: turn(0, -k * 0.9, 1.35) };
  });
  const reach = points[clip.parts.indexOf('handL')];
  let knuckles = 0;
  for (let i = 0; i < reach.length; i += 3) knuckles = Math.max(knuckles, Math.hypot(reach[i], reach[i + 1], reach[i + 2]));
  const fists = knuckles > 0.5 * arm;
  for (let f = 1; f < last; f++) {
    const t = f / last,
      course = keyed(t),
      [over, height] = course.slice(7),
      done = ease(0.62, 0.97, t);
    rig.load(first + f);
    carry(body, t, lying, standing, course, done);
    hip.position.set(laid.x + (seat - laid.x) * ease(0.04, 0.3, t) + (tall.x - seat) * over, 0.5, laid.z + (tall.z - laid.z) * over);
    body.refresh();
    // The shoes come in one after the other, low over the road.
    const feet = sides.map((_, i) => {
      const { foot, sole, knee } = start[i],
        to = stand[i],
        w = ease(i ? 0.05 : 0.13, i ? 0.27 : 0.36, t);
      const bendTo = knee.clone().lerp(forward, Math.min(1, 1.6 * w));
      bendTo.y += 0.6 * w;
      return { at: goal.lerpVectors(foot, to.foot, w).clone(), bendTo: bendTo.lerp(to.knee, done).normalize(), facing: sole.clone().slerp(to.sole, w), w };
    });
    const tread = () => {
      for (const [i, { at, bendTo, facing, w }] of feet.entries())
        plant(body, rig.legs[i], 'foot' + sides[i], at.clone(), bendTo, facing, 0.05 * size * Math.sin(Math.PI * w), 1 - done);
    };
    // On the road he rests on whatever is lowest; the legs take over as the seat comes up.
    ground(seatJoints);
    tread();
    if (skin) {
      hip.position.y += sink(f, true);
      body.refresh();
      tread();
      hip.position.y += sink(f, true);
      body.refresh();
    } else ground(seatJoints);
    hip.position.y += (tall.y - hip.position.y) * height;
    body.refresh();
    let room = 0;
    for (const [i, { at, w }] of feet.entries()) {
      const top = rig.at('leg' + sides[i]);
      const apart = Math.hypot(top.x - at.x, top.z - at.z),
        above = Math.sqrt(Math.max(0, folded ** 2 - apart ** 2));
      // Sitting well behind his shoes, no leg is folded and the seat stays down.
      room = Math.max(room, w * (at.y + above - top.y) * (skin ? ease(1.55 * folded, 1.05 * folded, apart) : 1));
    }
    hip.position.y += room;
    body.refresh();
    tread();
    pushUp(body, t, start, palms, size, fists);
    // He never floats, and nothing he lies on sinks in.
    const gap = skin ? sink(f, false) : contact - lowest(body, rig.nodes.keys());
    hip.position.y += gap < 0 ? gap : gap * ease(0.4, 0.3, t);
    body.refresh();
    rig.store(first + f);
  }
}

/** What is drawn at a wrist or knee hangs between two joints: rest the skin itself on the road, not its rigid parts. */
function restRise(clip: CrowdClip, geometry: BufferGeometry): void {
  const height = lowestVertex(clip, geometry),
    first = alphaCrowdClips.indexOf('get-up') * framesPerClip,
    stride = clip.parts.length * 16;
  for (let f = 1; f < last; f++) {
    const gap = (contact - height(first + f)) * ease(1, 0.8, f / last);
    for (const [part, name] of clip.parts.entries()) if (name !== 'root') (clip.matrices as Float32Array)[(first + f) * stride + part * 16 + 13] += gap;
  }
}

/** Under a big belly a leg, or an arm he rises on, finds its way out within one or two rows. Spread that over the rows
 * around it; a rise keeps the rows in which hands and feet already stand. */
function spreadLimbs(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry): void {
  const rig = puppet(clip, matrices),
    height = lowestVertex(clip, geometry),
    stride = clip.parts.length * 16,
    limbs = (names: string[]) => ['L', 'R'].flatMap(side => names.map(name => name + side)),
    legs = limbs(['leg', 'shin', 'foot']),
    all = [...legs, ...limbs(['arm', 'foreArm', 'hand'])];
  for (const [name, until, names] of [['death-crumple', last, legs], ['infection-rise', 12, all], ['get-up', 8, all]] as const) {
    const first = alphaCrowdClips.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    const rows = Array.from({ length: framesPerClip }, (_, f) => {
      rig.load(first + f);
      return rig.pose(names);
    });
    for (let round = 0; round < 6; round++) {
      const old = rows.map(row => new Map(row));
      for (let f = 1; f < until; f++)
        for (const joint of names)
          rows[f].set(joint, old[f - 1].get(joint)!.clone().slerp(old[f + 1].get(joint)!, 0.5).slerp(old[f].get(joint)!, 0.5));
    }
    for (let f = 1; f < until; f++) {
      rig.load(first + f);
      rig.blend(rows[f], 1);
      rig.store(first + f);
      // Never deeper in the road than flesh gives way.
      const rise = Math.max(0, -0.016 - height(first + f));
      for (const [part, joint] of clip.parts.entries()) if (joint !== 'root') matrices[(first + f) * stride + part * 16 + 13] += rise;
    }
  }
}

/** The infected crowd's bake carries its surface beside the rows. Run after every fall has been laid down. */
export function poseInfectedGround(clip: CrowdClip, geometry: BufferGeometry, traits?: Pick<AssetViewTraits, 'slackCollapse' | 'kneeFold' | 'hangingSkirt' | 'lapApron' | 'heavyBelly'>): void {
  if (!clip.binds || clip.frames < infectedClips.length * framesPerClip) return;
  const matrices = clip.matrices as Float32Array,
    points = jointPoints(clip, geometry);
  shiftWeight(clip, matrices, alphaCrowdClips);
  // Loose bodies already fall limb by limb.
  if (traits?.slackCollapse !== 'loose') settleLimbs(clip, matrices, points, alphaCrowdClips);
  poseSupportedRise(clip, matrices, points, alphaCrowdClips, traits?.kneeFold);
  restRise(clip, geometry);
  poseAlphaSpecials(clip, matrices, geometry);
  if (traits?.hangingSkirt) sinkSkirt(clip, matrices);
  if (traits?.lapApron) layPanel(clip, matrices);
  clip.palms = palmHulls(geometry, clip);
  clip.bearing = crawlHulls(geometry, clip);
  lowerPalms(clip, alphaCrowdClips, clothLayer(clip, traits));
  restOnRoad(clip, matrices, geometry, alphaCrowdClips, clothLayer(clip, traits));
  if (traits?.heavyBelly) spreadLimbs(clip, matrices, geometry);
  bearOnCloth(clip, geometry, alphaCrowdClips);
}
