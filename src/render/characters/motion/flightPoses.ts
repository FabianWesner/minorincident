import { Quaternion, Vector3 } from 'three';
import { framesPerClip } from '../crowdClipNames';
import { ease, pulse, tau } from './pose';
import type { Rig } from './slightAlpha';
import { turn, type Body, type Shape } from './turnoutPoses';

/**
 * Own rows of a man in a big flight helmet with a pack on his back (`clearVisor`), on top of the turnout pass: he lies
 * on the pack with the helmet on the road, folds at the knees and reaches for the ground when he goes over sideways,
 * takes blows over several rows, waves, hugs with both arms and keeps his boots where they stand.
 */
const last = framesPerClip - 1;
/** Rows that never leave the spot: the boots stay planted from the first to the last. */
const planted = /^(npc-(give|wave|glance|sign|gesture|look-around|water|wave-in|plead|hug|bang|press)|civ-startle|shoot|ally-swing)$/;
/** Share by which fast arms stay closer to the middle of their travel. */
const calmer: Record<string, number> = { 'civ-flee': 0.5, run: 0.08, 'ally-swing': 0.5, 'npc-sign': 0.25, 'infection-stagger': 0.25, 'civ-grabbed': 0.25 };

export function poseFlight(rig: Rig, body: Body, names: readonly string[], standing: Shape, down: { supine: Shape; flank: Shape }, lowElbow = false): void {
  for (const name of names) {
    const start = names.indexOf(name) * framesPerClip;
    if (calmer[name]) calm(rig, start, calmer[name]);
    if (/^(death-side|flung)$/.test(name)) {
      keel(rig, body, start, down.flank);
      continue;
    }
    if (/^(hurt|stagger-)/.test(name)) flinch(rig, body, start);
    if (name === 'ally-swing') rig.soften(start, 2.2);
    // A fall starts at once and takes its time on the way down.
    if (/^(die|death-back|knockdown)$/.test(name)) body.retime(start, t => (t < 0.2 ? 1.15 * t : t < 0.8 ? 0.23 + 0.72 * (t - 0.2) : 0.662 + 1.69 * (t - 0.8)));
    if (/^npc-(sit-down|stand-up)$/.test(name)) {
      soles(rig, body, start, name === 'npc-stand-up');
      continue;
    }
    for (let f = 0; f <= last; f++) {
      const t = f / last;
      if (!planted.test(name)) break;
      rig.load(start + f);
      if (name === 'npc-wave') wave(rig, t, lowElbow);
      else if (name === 'npc-hug') hug(rig, t);
      plant(rig, standing);
      rig.store(start + f);
    }
    if (name === 'npc-wave') rig.soften(start, 1.9);
  }
}

/** Draw both arms towards the middle of their travel. A cycle stays a cycle. */
function calm(rig: Rig, start: number, share: number) {
  const joints = ['armL', 'armR', 'foreArmL', 'foreArmR', 'handL', 'handR'];
  const mean = new Map(joints.map(name => [name, new Quaternion(0, 0, 0, 0)]));
  for (let f = 0; f <= last; f++) {
    rig.load(start + f);
    for (const [name, sum] of mean) {
      const q = rig.nodes.get(name)!.quaternion,
        sign = sum.dot(q) < 0 ? -1 : 1;
      sum.set(sum.x + q.x * sign, sum.y + q.y * sign, sum.z + q.z * sign, sum.w + q.w * sign);
    }
  }
  for (const q of mean.values()) q.normalize();
  for (let f = 0; f <= last; f++) {
    rig.load(start + f);
    rig.blend(mean, share);
    rig.store(start + f);
  }
}

/** The blow builds up over a third of the row instead of standing there at once. */
function flinch(rig: Rig, body: Body, start: number) {
  rig.load(start);
  const opening = body.shape();
  for (let f = 1; f <= last; f++) {
    rig.load(start + f);
    body.blend(opening, 1 - ease(-0.06, 0.42, f / last) * 0.92);
    rig.store(start + f);
  }
}

const boots = new Map<Shape, { at: Vector3; facing: Quaternion }[]>();
function plant(rig: Rig, standing: Shape) {
  let feet = boots.get(standing);
  if (!feet) {
    const now = new Map([...rig.nodes].map(([name, n]) => [name, { p: n.position.clone(), q: n.quaternion.clone() }]));
    const put = (shape: Shape) => {
      for (const [name, n] of rig.nodes) {
        n.position.copy(shape.get(name)!.p);
        n.quaternion.copy(shape.get(name)!.q);
      }
      rig.nodes.get('hip')!.updateMatrixWorld(true);
    };
    put(standing);
    feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
    boots.set(standing, feet);
    put(now);
  }
  for (const [i, leg] of rig.legs.entries()) leg.solve(feet[i].at, new Vector3(1, 0.1, i ? 0.22 : -0.22), feet[i].facing, 1, true);
}

/** The seat lifts the whole row as he settles on it: let the boots give way by as much, so they stay on the road. */
function soles(rig: Rig, body: Body, start: number, rising: boolean) {
  rig.load(start + (rising ? 0 : last));
  const seated = ['footL', 'footR'].map(name => body.lowest(name));
  for (let f = 0; f <= last; f++) {
    rig.load(start + f);
    const w = ease(0, 1, rising ? 1 - f / last : f / last);
    for (const [i, leg] of rig.legs.entries()) {
      const name = 'foot' + 'LR'[i],
        goal = rig.at(name);
      goal.y += seated[i] * w - body.lowest(name);
      leg.solve(goal, new Vector3(1, 0.5, i ? 0.2 : -0.2), rig.facing(name), 1, true);
    }
    rig.store(start + f);
  }
}

/** Glove up beside the helmet, palm ahead, two easy sweeps from the elbow. */
function wave(rig: Rig, t: number, lowElbow: boolean) {
  const up = ease(0, 0.38, t) * ease(1, 0.64, t),
    sweep = Math.sin((t - 0.26) * tau * 2.1) * pulse(0.14, 0.5, 0.86, t);
  const arm = rig.arms[1],
    shoulder = rig.at('armR'),
    from = rig.at('handR');
  const goal = shoulder.clone().add(lowElbow ? new Vector3(0.17, 0.13, 0.31 + 0.085 * sweep) : new Vector3(0.1, 0.24, 0.33 + 0.085 * sweep));
  // Out to the side on the way up, never across the chest.
  goal.lerpVectors(from, goal, up).add(new Vector3(-0.04, 0, 0.3).multiplyScalar(4 * up * (1 - up)));
  arm.solve(goal, new Vector3(-0.15, -1, 0.9), rig.facing('handR').slerp(turn(-0.35 * sweep, -1.1, Math.PI - 0.25), up), ease(0, 0.45, up), true);
  const head = rig.nodes.get('head')!;
  head.quaternion.multiply(turn(0.05 * sweep, 0, 0));
  head.updateMatrixWorld(true);
}

/** Both arms round somebody, a slow squeeze in the middle. */
function hug(rig: Rig, t: number) {
  const chest = rig.at('torso'),
    squeeze = pulse(0.1, 0.5, 0.9, t);
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1;
    const goal = new Vector3(chest.x + 0.37 - 0.035 * squeeze, chest.y - 0.02 + 0.05 * i + 0.02 * squeeze, chest.z + k * (0.2 - 0.03 * squeeze));
    arm.solve(goal, new Vector3(-0.1, -0.45, k), turn(k * 0.25, k * 0.95, Math.PI / 2 - 0.05), 1, true);
  }
}

/**
 * Over sideways: the knees give, the free hand goes down to the road, the hip lands and the shoulder follows it.
 * The boots stay down until the hip has landed.
 */
function keel(rig: Rig, body: Body, start: number, flank: Shape) {
  rig.load(start);
  const opening = body.shape();
  const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
  const node = (name: string) => rig.nodes.get(name)!;
  const legs = () => {
    for (const [i, leg] of rig.legs.entries()) leg.solve(feet[i].at, new Vector3(1, 0.35, i ? 0.5 : 0.1), feet[i].facing, 1, true);
  };
  // Buckling: hips drop towards the right heel, trunk swings over, the right glove reaches out.
  const hipY = node('hip').position.y;
  node('hip').position.add(new Vector3(-0.07, -0.17, 0.13));
  node('hip').quaternion.copy(turn(0.36, -0.1, -0.1));
  node('torso').quaternion.copy(turn(0.26, -0.16, -0.24));
  node('head').quaternion.copy(turn(-0.24, 0.1, 0.12));
  body.refresh();
  legs();
  rig.arms[1].solve(rig.at('armR').add(new Vector3(0.12, -0.24, 0.26)), new Vector3(-0.4, 0.3, 1), turn(0.7, -0.4, 0.5), 1, true);
  rig.arms[0].solve(rig.at('armL').add(new Vector3(0.2, -0.1, -0.24)), new Vector3(-0.4, -0.5, -1), turn(-0.7, 0.3, 0.5), 1, true);
  const buckled = body.shape();
  // Landing on the hip, propped on that hand.
  body.set(opening);
  node('hip').position.set(-0.05, Math.min(0.2, hipY), 0.27);
  node('hip').quaternion.copy(turn(0.85, 0.2, -0.05));
  node('torso').quaternion.copy(turn(0.22, 0.05, -0.2));
  node('head').quaternion.copy(turn(-0.34, 0.05, 0.1));
  body.refresh();
  node('hip').position.y += 0.008 - body.lowest('hip');
  body.refresh();
  legs();
  const shoulder = rig.at('armR');
  rig.arms[1].solve(new Vector3(shoulder.x + 0.16, 0.09, shoulder.z + 0.12), new Vector3(-0.5, 0.4, 1), turn(0.2, -0.9, 1.35), 1, true);
  rig.arms[0].solve(rig.at('armL').add(new Vector3(0.22, -0.2, -0.05)), new Vector3(0, 0.2, -1), turn(-0.3, 0.3, 0.9), 1, true);
  const landed = body.shape();
  const lying = new Map([...flank].map(([name, { p, q }]) => [name, { p: name === 'hip' ? p.clone().add(new Vector3(0, 0, 0.34)) : p, q }]));
  for (let f = 0; f <= last; f++) {
    const t = f / last;
    body.set(opening);
    body.blend(buckled, ease(0, 0.4, t));
    body.blend(landed, ease(0.24, 0.66, t));
    const over = ease(0.5, 0.96, t);
    if (over < 1) {
      body.floor(0);
      // Boots hold the road while the body goes over them, then the knees draw up.
      legs();
    }
    body.blend(lying, over);
    body.floor(over);
    rig.store(start + f);
  }
  rig.soften(start, 1.1);
}

/** On the pack: hips and pack both bear, the helmet tips back until it rests on the road. */
export function lieOnPack(body: Body): void {
  const { rig } = body;
  const hip = rig.nodes.get('hip')!,
    head = rig.nodes.get('head')!;
  // Settle a rising measure on zero between two angles.
  const settle = (low: number, high: number, measure: (angle: number) => number) => {
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2;
      if (measure(middle) < 0) low = middle;
      else high = middle;
    }
    measure(high);
  };
  settle(1.0, 1.75, angle => {
    hip.quaternion.copy(turn(0, 0, 2.75 - angle));
    hip.position.y = 0.3;
    body.refresh();
    // More tilt back lowers the pack against the seat.
    return body.lowest('torso') - body.lowest('hip');
  });
  hip.position.y += 0.006 - Math.min(body.lowest('hip'), body.lowest('torso'));
  body.refresh();
  settle(-0.6, 0.5, angle => {
    head.quaternion.copy(turn(0, 0.5, -angle));
    body.refresh();
    return body.lowest('head') - 0.006;
  });
}
