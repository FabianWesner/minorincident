import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { poseClerk } from './medicPoses';
import { fieldBearing, personalize } from './bearing';
import { officer } from './officer';
import { ease, pulse, tau, type Movement, type Pose } from './pose';
import { rescue } from './rescue';
import { residents } from './residents';
import { puppet, type Rig } from './slightAlpha';

const sides = [
  ['L', -1],
  ['R', 1],
] as const;

/** Spread the peaks of a fast blow over the samples beside them, so the fist draws an arc. Both ends hold. */
function eased(movement: Movement, reach: number): Movement {
  return t => {
    const d = Math.min(reach, t, 1 - t),
      [a, p, b] = [movement(t - d), movement(t), movement(t + d)];
    for (const [joint, move] of Object.entries(p))
      p[joint] = move.map((v, i) => 0.4 * (v ?? 0) + 0.3 * ((a[joint]?.[i] ?? 0) + (b[joint]?.[i] ?? 0))) as Pose[string];
    return p;
  };
}

/** Hand high beside the cap, elbow out, the palm swinging about the forearm. */
function hail(t: number): Pose {
  const p = residents.idle(t),
    raised = ease(0, 0.28, t) * ease(1, 0.72, t),
    sweep = Math.sin(t * tau * 2) * raised;
  p.torso[0] -= 0.07 * raised;
  p.head[1] -= 0.16 * raised;
  p.head[0] += 0.06 * raised;
  p.armR = [-0.14 - 1.3 * raised, 0, 0.21 + 0.1 * raised];
  p.foreArmR = [0.12 - (1.02 - 0.26 * sweep) * raised, 0, 0.2 + 0.1 * raised];
  p.handR = [0.22 * sweep, 0, 0];
  return p;
}

/** A blow from the side: the trunk whips away from it, the far foot catches him, and his hand goes to the struck arm. */
function rocked(t: number, side: number): Pose {
  const p = residents.idle(0),
    blow = pulse(0, 0.2, 0.62, t),
    hold = pulse(0.12, 0.42, 1, t);
  const [near, far] = side > 0 ? ['R', 'L'] : ['L', 'R'];
  p.hip = [0.16 * side * blow, 0.22 * side * blow, 0.04 * blow, -0.07 * blow, -0.02 - 0.06 * hold, -0.1 * side * blow];
  p.torso = [-0.42 * side * blow - 0.12 * side * hold, 0.5 * side * blow, 0.16 * blow - 0.24 * hold];
  p.head = [0.4 * side * blow - 0.1 * side * hold, -0.45 * side * blow, 0.2 * blow - 0.16 * hold];
  // The struck arm is flung out, then hangs; the other hand reaches across to it.
  p['arm' + near] = [-side * (0.15 + 0.75 * blow), 0, -0.35 * blow + 0.1 * hold];
  p['foreArm' + near] = [0, 0, 0.35 + 0.5 * blow + 0.3 * hold];
  p['arm' + far] = [side * (0.12 - 0.3 * hold), -side * 0.5 * hold, 0.8 * hold];
  p['foreArm' + far] = [0, -side * 0.85 * hold, 0.4 + 1.3 * hold];
  p['leg' + far][0] += 0.3 * side * blow;
  p['leg' + far][2] += 0.2 * hold;
  p['shin' + far][2] -= 0.4 * hold;
  p['leg' + near][2] += 0.3 * hold;
  p['shin' + near][2] -= 0.55 * hold;
  return p;
}

/** A blow to the belly folds him over both forearms, knees giving, before he straightens. */
function doubled(t: number): Pose {
  const p = residents.idle(0),
    hit = pulse(0, 0.3, 1, t);
  p.hip = [0, 0, 0.12 * hit, -0.1 * hit, -0.02 - 0.07 * hit, 0];
  p.torso = [0, 0.12 * hit, -1.05 * hit];
  p.head = [0, 0, 0.5 * hit];
  for (const [s, k] of sides) {
    p['arm' + s] = [k * (0.12 - 0.2 * hit), -0.2 * k * hit, 0.75 * hit];
    p['foreArm' + s] = [0, 0.9 * k * hit, 0.25 + 1.35 * hit];
    p['leg' + s][2] += 0.4 * hit;
    p['shin' + s][2] -= 0.6 * hit;
    p['foot' + s] = [0, 0, 0.09 + 0.2 * hit];
  }
  return p;
}

/** Both fists meet the door at chest height, one after the other, with the weight behind them. */
function pound(t: number): Pose {
  const p = residents.idle(0);
  const drive = Math.sin(t * tau);
  p.torso = [0, 0.18 * drive, -0.2 - 0.06 * Math.abs(drive)];
  p.head = [0, -0.12 * drive, 0.12];
  for (const [s, k] of sides) {
    const hit = Math.max(0, k * drive),
      coil = Math.max(0, -k * drive);
    p['arm' + s] = [-0.3 * k, 0.15 * k, 0.42 + 0.7 * hit - 0.15 * coil];
    p['foreArm' + s] = [0, 0.15 * k, 1.45 - 0.95 * hit + 0.2 * coil];
    p['hand' + s] = [0, 0, -0.1];
  }
  p.legR[2] += 0.3;
  p.shinR[2] -= 0.3;
  p.legL[2] -= 0.16;
  p.shinL[2] -= 0.1;
  return p;
}

/** He stands ready as before, elbows off his kit, with the open palms turned forward. */
function open(t: number): Pose {
  const p = residents.idle(t);
  personalize(p, 'npc.lab-guard', 'idle', t);
  fieldBearing(p, 'npc.lab-guard', 'idle', t);
  for (const [s, k] of sides) {
    p['arm' + s][0] += 0.14 * k;
    p['foreArm' + s][0] += 0.12 * k;
    p['foreArm' + s][1] -= 0.75 * k;
    p['hand' + s][1] -= 0.45 * k;
  }
  return p;
}

/** Both palms out before his chest, below the chin, so neither hides his eyes under the cap. */
export function standBack(t: number): Pose {
  const p = rescue['npc-stand-back'](t);
  for (const [s, k] of sides) {
    p['arm' + s][2] -= 0.42;
    p['arm' + s][0] = -0.3 * k;
  }
  return p;
}

/** On his rounds he carries his arms off the kit, as on his other walks. */
function patrol(t: number): Pose {
  const p = residents.walk(t);
  personalize(p, 'npc.lab-guard', 'walk', t);
  fieldBearing(p, 'npc.lab-guard', 'npc-walk', t);
  return p;
}

/** The guard moves under his kit as the officer does. turnoutPoses.ts carries his falls, crawl and rise. */
export const guard: Record<string, Movement> = {
  ...officer,
  idle: open,
  walk: patrol,
  'ally-swing': eased(officer['ally-swing'], 0.07),
  hurt: doubled,
  'npc-wave': hail,
  'npc-bang': pound,
  'npc-stand-back': standBack,
  'stagger-left': t => rocked(t, -1),
  'stagger-right': t => rocked(t, 1),
};

/** His right hand as modelled: where the fingers point, and where the palm looks. */
const fingers = new Vector3(0.045, -0.959, 0.28).normalize(),
  palm = new Vector3(-0.727, -0.225, -0.65).addScaledVector(fingers, -new Vector3(-0.727, -0.225, -0.65).dot(fingers)).normalize();
const basis = (along: Vector3, face: Vector3) => new Matrix4().makeBasis(along, face, new Vector3().crossVectors(along, face));

/** Turn of a hand whose fingers point `along` while its palm lies on what is below. */
function laid(along: Vector3, k: number): Quaternion {
  const mirror = new Vector3(1, 1, k),
    down = new Vector3(0, -1, 0).addScaledVector(along, along.y).normalize();
  const from = basis(fingers.clone().multiply(mirror), palm.clone().multiply(mirror));
  return new Quaternion().setFromRotationMatrix(basis(along, down).multiply(from.transpose()));
}

/** Seated, each palm lies flat on its thigh, fingers towards the knee. */
function rest(name: string, rig: Rig, t: number) {
  const seated = name === 'npc-sit-down' ? ease(0.55, 1, t) : name === 'npc-stand-up' ? 1 - ease(0, 0.4, t) : 1;
  if (!seated) return;
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      side = 'LR'[i];
    const thigh = rig.at('leg' + side),
      along = rig.at('shin' + side).sub(thigh);
    const goal = thigh.addScaledVector(along, 0.42).add(new Vector3(0, 0.127, 0.01 * k));
    along.normalize();
    arm.solve(goal, new Vector3(-0.8, 0, k), laid(along, k), seated, true);
  }
}

const upright = /^(idle|walk|npc-walk|npc-look|hurt|stagger-|npc-(carry|cane|give|wave|glance|gesture|sign|water)|infected-(run|lurch|sprint)|infection-stagger|parcel-walk)/,
  cyclic = /walk|infected-/;
/** Half depth and half width of a thigh with its cargo pocket and a hand's thickness, from the line between the joints. */
const thighDepth = 0.24,
  thighWidth = 0.215;

/** How far a hand has to move out to hang beside its thigh and not in the pocket. */
function sunk(rig: Rig, side: string, k: number): number {
  const hip = rig.at('leg' + side),
    knee = rig.at('shin' + side),
    hand = fingers.clone().multiply(new Vector3(1, 1, k)).multiplyScalar(0.08).applyQuaternion(rig.facing('hand' + side)).add(rig.at('hand' + side));
  const down = (hip.y - hand.y) / Math.max(0.05, hip.y - knee.y),
    middle = hip.lerp(knee, Math.min(1, Math.max(0, down))),
    ahead = (hand.x - middle.x) / thighDepth;
  if (Math.abs(ahead) >= 1) return 0;
  const width = thighWidth * Math.sqrt(1 - ahead * ahead) * ease(-0.55, -0.1, down) * ease(1.6, 1.2, down),
    out = (hand.z - middle.z) * k;
  // A hand held before the belly is not beside the thigh.
  return out < -0.06 ? 0 : Math.max(0, width - out);
}

/** Hands that swing past the thighs pass outside the pockets, eased over the rows beside them. */
function clearPockets(rig: Rig, first: number, wrap: boolean) {
  const last = framesPerClip - 1,
    reach = 5;
  const row = (f: number) => (wrap ? (f + last) % last : Math.min(last, Math.max(0, f)));
  const need = Array.from({ length: framesPerClip }, (_, f) => {
    rig.load(first + f);
    return sides.map(([s, k]) => sunk(rig, s, k));
  });
  const around = (rows: number[][], f: number, i: number) => Array.from({ length: 2 * reach + 1 }, (_, d) => rows[row(f + d - reach)][i]);
  const wide = need.map((_, f) => sides.map((_, i) => Math.max(...around(need, f, i))));
  for (let f = 0; f < framesPerClip; f++) {
    const push = sides.map((_, i) => around(wide, f, i).reduce((a, b) => a + b) / (2 * reach + 1));
    if (!push[0] && !push[1]) continue;
    rig.load(first + f);
    for (const [i, [s, k]] of sides.entries()) {
      if (!push[i]) continue;
      const shoulder = rig.at('arm' + s),
        wrist = rig.at('hand' + s),
        elbow = rig.at('foreArm' + s).sub(shoulder.lerp(wrist, 0.5));
      rig.arms[i].solve(wrist.add(new Vector3(0, 0.25 * push[i], k * push[i])), elbow, rig.facing('hand' + s), 1, true);
    }
    rig.store(first + f);
  }
}

/** He crawls as the depot clerk does, his palms on the road, and lays both hands on his thighs when he sits. */
export function poseGuard(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseClerk(clip, matrices, names, points);
  const rig = puppet(clip, matrices);
  for (const [i, name] of names.entries()) {
    if (upright.test(name)) clearPockets(rig, i * framesPerClip, cyclic.test(name));
    if (!/^npc-(sit|stand-up)/.test(name)) continue;
    for (let f = 0; f < framesPerClip; f++) {
      rig.load(i * framesPerClip + f);
      rest(name, rig, f / (framesPerClip - 1));
      rig.store(i * framesPerClip + f);
    }
  }
}
