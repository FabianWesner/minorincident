import { Euler, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease, pulse, tau } from './pose';
import { lieOnPack, poseFlight } from './flightPoses';
import { puppet, type Rig } from './slightAlpha';

/**
 * Pose pass for a figure in bulky turnout gear. The shared rows are authored for a slim body and settle by its lowest
 * vertex, which leaves a wide helmet or one boot holding up the whole man. Here he comes to rest on chest and hips with
 * his limbs on the floor, kneels when he crawls, rests his hands on his thighs and grips the pry bar. Rows keep their
 * timing. Runs once per loaded bake.
 */
export type Shape = Map<string, { p: Vector3; q: Quaternion }>;

/** Width in samples of the easing spread over snapping moves. */
const snaps: Record<string, number> = {
  hurt: 1.5,
  'stagger-left': 1.5,
  'stagger-right': 1.5,
  swing: 1.4,
  'ally-swing': 0.8,
  'npc-wave': 1,
  'civ-startle': 0.8,
};
/** Radians the left forearm is let down in rows that carry it level. */
const relaxed: Record<string, number> = { run: 0.62, 'civ-flee': 0.4, walk: 0.3, idle: 0.3 };
const supine = /^(die|death-back|knockdown)$/,
  prone = /^(death-crumple|infection-collapse)$/,
  flank = /^(death-side|flung)$/;

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
export const turn = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const about = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);

/** A visored man takes blows and flings his arms more gently: wider easing on top of `snaps`. */
const eased: Record<string, number> = {
  hurt: 3,
  'stagger-left': 3,
  'stagger-right': 3,
  'ally-swing': 2,
  'civ-flee': 1.6,
  'civ-startle': 2,
  'npc-wave': 2.2,
};
const gestures = /^(npc-(bang|stand-back)|civ-grabbed)$/;

export function poseTurnout(
  clip: CrowdClip,
  matrices: Float32Array,
  names: readonly string[],
  points: number[][],
  visor = false,
): void {
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points);
  const first = (name: string) => names.indexOf(name) * framesPerClip;
  const last = framesPerClip - 1;
  rig.load(first('idle'));
  const standing = body.shape();
  const down = { supine: lieSupine(body, visor), prone: lieProne(body), flank: lieFlank(body) };
  const knees = allFours(body, 0, 0),
    kneeling = halfKneel(body, standing),
    rising = visor ? halfKneel(body, standing, -2.5) : kneeling;
  for (const name of names) {
    const start = first(name);
    const width = (visor && eased[name]) || snaps[name];
    if (width) rig.soften(start, width);
    // A fall takes the whole row: the shared one is flat after a third of it.
    if (flank.test(name)) body.retime(start, t => (t < 0.2 ? 1.5 * t : 0.3 + 0.45 * (t - 0.2)));
    else if (/^(hurt|stagger-)/.test(name)) body.retime(start, t => (t < 0.22 ? 0.95 * t : 0.21 + 0.79 * ((t - 0.22) / 0.78) ** 1.6));
    rig.load(start);
    const opening = body.shape();
    rig.load(start + last);
    const ending = body.shape();
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / last;
      rig.load(start + f);
      if (supine.test(name)) body.blend(down.supine, ease(0.36, 0.84, t));
      else if (prone.test(name)) body.blend(down.prone, ease(0.4, 0.86, t));
      else if (flank.test(name)) body.blend(down.flank, ease(0.42, 0.96, t));
      else if (name === 'get-up') {
        body.blend(down.supine, 1 - ease(0.02, 0.34, t));
        // Up over one knee, pushing off the other thigh, not off a boot in front of him.
        if (visor) body.blend(rising, ease(0.44, 0.62, t) * (1 - ease(0.66, 0.92, t)));
      }
      else if (name === 'infection-rise') {
        body.set(down.prone);
        body.blend(knees, ease(0.06, 0.4, t));
        const up = ease(0.42, 0.68, t);
        body.blend(kneeling, up);
        if (up > 0 && up < 1) stepThrough(rig, up);
        body.blend(ending, ease(0.7, 0.98, t));
        body.sway(0.05 * pulse(0.05, 0.3, 0.6, t) * Math.sin(t * 41));
      } else if (name === 'crawl') body.set(allFours(body, t, 1));
      else if (name.startsWith('npc-sit') || name === 'npc-stand-up') {
        const rest = name === 'npc-sit-down' ? ease(0.55, 0.95, t) : name === 'npc-stand-up' ? 1 - ease(0.12, 0.5, t) : 1;
        if (rest) restHands(rig, rest, visor);
      } else if (name === 'ff-pry') pry(rig, t);
      else if (name === 'ally-swing') body.blend(opening, ease(0.62, 1, t));
      else if (name === 'swing') {
        recover(rig, body, standing, t);
        if (visor) levelHead(rig, standing, 0.6);
      }
      else if (/^(hurt|stagger-)/.test(name)) {
        body.blend(opening, 0.22);
        if (visor) {
          // The big helmet barely tips: less neck.
          levelHead(rig, standing, 0.65);
        }
      } else if (visor && name === 'infection-stagger') levelHead(rig, standing, 0.5);
      else if (visor && gestures.test(name)) {
        clearFace(rig);
        if (name === 'npc-bang') pound(rig, t);
      }
      else if (relaxed[name]) relaxLeft(rig, relaxed[name]);
      else if (!width) continue;
      if (/^(die|death-|knockdown|flung|get-up|infection-collapse|infection-rise|crawl)/.test(name)) body.floor(name === 'crawl' ? 0 : 1);
      if (visor && name === 'get-up') plantLeft(body, ease(0.46, 0.56, t));
      rig.store(start + f);
    }
    if (visor && gestures.test(name)) rig.soften(start, name === 'npc-bang' ? 0.7 : 1.8);
  }
  if (visor) poseFlight(rig, body, names, standing, down);
}

export type Body = ReturnType<typeof figure>;
/** Whole-body shapes and floor contact of the gear as it is worn. */
export function figure(rig: Rig, parts: string[], points: number[][]) {
  const v = new Vector3();
  const lowest = (name: string) => {
    const m = rig.nodes.get(name)!.matrixWorld,
      p = points[parts.indexOf(name)];
    let low = Infinity;
    for (let i = 0; i < p.length; i += 3) low = Math.min(low, v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m).y);
    return low;
  };
  const refresh = () => rig.nodes.get('hip')!.updateMatrixWorld(true);
  const solid = [...rig.nodes.keys()].filter(name => points[parts.indexOf(name)]?.length);
  const shape = (): Shape => new Map([...rig.nodes].map(([name, n]) => [name, { p: n.position.clone(), q: n.quaternion.clone() }]));
  const blend = (to: Shape, w: number) => {
    if (w <= 0) return;
    for (const [name, n] of rig.nodes) {
      const { p, q } = to.get(name)!;
      n.position.lerp(p, w);
      n.quaternion.slerp(q, w);
    }
    refresh();
  };
  return {
    rig,
    lowest,
    refresh,
    shape,
    blend,
    set: (to: Shape) => blend(to, 1),
    /** The gear touches the floor, never less and never more. A lying body may press its thick sleeves in. */
    floor(lying = 0) {
      const low = (names: string[]) => Math.min(...names.map(lowest));
      const sleeve = solid.filter(name => /^(arm|foreArm)/.test(name));
      const rest = low(solid.filter(name => !sleeve.includes(name)));
      rig.nodes.get('hip')!.position.y += 0.006 - Math.min(rest, low(sleeve) + 0.05 * lying);
      refresh();
    },
    sway(angle: number) {
      rig.nodes.get('head')!.quaternion.multiply(turn(angle, angle, 0));
      refresh();
    },
    /** Play the row on another clock. */
    retime(start: number, clock: (t: number) => number) {
      const rows = Array.from({ length: framesPerClip }, (_, f) => {
        rig.load(start + f);
        return shape();
      });
      for (let f = 0; f < framesPerClip; f++) {
        const at = Math.max(0, Math.min(framesPerClip - 1.001, clock(f / (framesPerClip - 1)) * (framesPerClip - 1)));
        blend(rows[Math.floor(at)], 1);
        blend(rows[Math.floor(at) + 1], at % 1);
        rig.store(start + f);
      }
    },
    /** Tip a joint about a level axis until its gear reaches the floor. */
    touch(name: string, axis: Vector3, side: number, arm: number) {
      const n = rig.nodes.get(name)!,
        parent = new Quaternion();
      for (let i = 0; i < 12; i++) {
        const gap = lowest(name) - 0.006;
        if (Math.abs(gap) < 0.002) break;
        n.parent!.matrixWorld.decompose(new Vector3(), parent, new Vector3());
        const step = Math.max(-0.25, Math.min(0.25, gap / arm)) * side;
        // The turn is given in world space.
        n.quaternion.premultiply(parent.clone().invert().multiply(about(axis, step)).multiply(parent));
        n.updateMatrixWorld(true);
      }
    },
    /** Reach along the floor. The hand or boot ends up lying on it. */
    lay(kind: 'arms' | 'legs', i: number, to: Vector3, pole: Vector3, end: Quaternion) {
      const limb = rig[kind][i],
        name = (kind === 'arms' ? 'hand' : 'foot') + 'LR'[i];
      const goal = to.clone(),
        bend = pole.clone().normalize(),
        lower = (kind === 'arms' ? 'foreArm' : 'shin') + 'LR'[i];
      for (let k = 0; k < 8; k++) {
        limb.solve(goal, bend, end, 1, true);
        // The wrist follows the forearm, whatever the solver was asked for.
        limb.end.quaternion.copy(end);
        limb.end.updateMatrixWorld(true);
        goal.y -= lowest(name) - 0.006;
        goal.y = Math.max(0.02, goal.y);
        // Elbows and knees stay above ground too.
        if (lowest(lower) < 0) bend.y += 0.25;
      }
    },
  };
}

function trunk(body: Body, facing: Quaternion) {
  const { rig } = body;
  rig.rest();
  const hip = rig.nodes.get('hip')!;
  hip.position.set(0, 0.3, 0);
  hip.quaternion.copy(facing);
  body.refresh();
  hip.position.y += 0.006 - body.lowest('hip');
  body.refresh();
}

/** On his back: helmet rim on the road, face turned aside, one knee fallen outwards. */
function lieSupine(body: Body, visor: boolean): Shape {
  const { rig } = body;
  trunk(body, turn(0, 0, 1.55));
  if (visor) lieOnPack(body);
  else {
    body.touch('torso', Z, 1, 0.3);
    rig.nodes.get('head')!.quaternion.copy(turn(0, 0.62, -0.1));
    body.refresh();
    body.touch('head', Z, 1, 0.32);
  }
  const chest = rig.at('torso');
  body.lay('arms', 0, new Vector3(chest.x - 0.02, 0.05, -0.52), new Vector3(0.6, 0.1, -1), turn(0, 1.2, 0));
  body.lay('arms', 1, new Vector3(chest.x + 0.12, 0.05, 0.47), new Vector3(-0.4, 0.1, 1), turn(0, -1.3, 0.1));
  body.lay('legs', 0, new Vector3(0.5, 0.08, -0.19), new Vector3(0, 1, -0.5), turn(0, 0.75, -0.2));
  body.lay('legs', 1, new Vector3(0.4, 0.08, 0.2), new Vector3(0, 0.75, 1), turn(0, -0.95, -0.2));
  return body.shape();
}

/** Face down, cheek towards the road, one arm up beside the helmet. */
function lieProne(body: Body): Shape {
  const { rig } = body;
  trunk(body, turn(0, 0, -1.55));
  body.touch('torso', Z, -1, 0.3);
  rig.nodes.get('head')!.quaternion.copy(turn(0, -0.8, 0.1));
  body.refresh();
  body.touch('head', Z, -1, 0.32);
  const neck = rig.at('head');
  body.lay('arms', 0, new Vector3(neck.x + 0.06, 0.05, -0.46), new Vector3(-0.4, 0.1, -1), turn(0, 0.2, 0.15));
  body.lay('arms', 1, new Vector3(neck.x - 0.38, 0.05, 0.46), new Vector3(0.4, 0.1, 1), turn(0, -0.4, 0.1));
  body.lay('legs', 0, new Vector3(-0.44, 0.08, -0.24), new Vector3(0.2, -0.1, -1), turn(0, 0.5, -0.9));
  body.lay('legs', 1, new Vector3(-0.5, 0.08, 0.17), new Vector3(0.2, -0.3, 1), turn(0, -0.35, -0.9));
  return body.shape();
}

/** On his right shoulder, rolled a little onto the pack, knees drawn up. */
function lieFlank(body: Body): Shape {
  const { rig } = body;
  const roll = (angle: number) => {
    trunk(body, about(X, 1.55).multiply(about(Y, angle)));
    body.touch('torso', X, 1, 0.3);
    rig.nodes.get('head')!.quaternion.copy(turn(0, -0.2, -0.12));
    body.refresh();
  };
  roll(1.05);
  // A deep pack props the chest up so high that the head only reaches the road through it: then he lies square on his flank.
  if (rig.at('head').y > 0.4) roll(0.2);
  body.touch('head', X, 1, 0.32);
  const chest = rig.at('torso');
  body.lay('arms', 1, new Vector3(0.42, 0.05, chest.z + 0.32), new Vector3(0.5, -0.3, -1), turn(0, -1.2, 0.2));
  body.lay('arms', 0, new Vector3(0.4, 0.06, chest.z + 0.02), new Vector3(0.2, 1, -0.4), turn(0, 0.6, 0.2));
  body.lay('legs', 1, new Vector3(0.2, 0.08, -0.46), new Vector3(1, 0.1, 0.3), turn(0, -0.7, -0.3));
  body.lay('legs', 0, new Vector3(0.02, 0.09, -0.54), new Vector3(1, 0.6, 0.1), turn(0, -0.5, -0.4));
  return body.shape();
}

/** Knees and palms down. One knee and the opposite hand travel together. */
export function allFours(body: Body, t: number, stride: number): Shape {
  const { rig } = body;
  const beat = t * tau;
  rig.rest();
  const node = (name: string) => rig.nodes.get(name)!;
  node('hip').position.set(-0.16, 0.37 + 0.008 * stride * Math.cos(beat * 2), 0.025 * stride * Math.sin(beat));
  node('hip').quaternion.copy(turn(0.06 * stride * Math.sin(beat), 0.09 * stride * Math.cos(beat), -1.48));
  node('torso').quaternion.copy(turn(-0.08 * stride * Math.sin(beat), -0.15 * stride * Math.cos(beat), -0.04));
  node('head').quaternion.copy(turn(0, 0.12 * stride * Math.sin(beat - 0.6), 1.12));
  body.refresh();
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      { reach, lift } = step((t + 0.5 * i) % 1);
    const palm = turn(0, 0, 1.45 - 0.4 * lift * stride);
    // Flat palms: the wrist stands a glove's thickness over the road.
    arm.solve(
      new Vector3(0.33 + crawlReach * reach * stride, 0.075 + 0.09 * lift * stride, k * 0.27),
      new Vector3(-0.8, 0.3, k),
      palm,
      1,
      true,
    );
  }
  for (const [i, leg] of rig.legs.entries()) {
    const k = i ? 1 : -1,
      { reach, lift } = step((t + 0.5 + 0.5 * i) % 1);
    // The ankle trails its knee on the instep.
    leg.solve(
      new Vector3(-0.42 + crawlReach * reach * stride, 0.115 + 0.05 * lift * stride, k * 0.15),
      new Vector3(0.6, -1, k * 0.2),
      turn(0, 0, -2.75),
      1,
      true,
    );
  }
  return body.shape();
}
/** Half the way a planted limb travels, matching the crawl's road speed. */
const crawlReach = 0.106;

function step(phase: number) {
  const swing = phase > 0.6;
  return { reach: swing ? -1 + 2 * ease(0.6, 1, phase) : 1 - (2 * phase) / 0.6, lift: swing ? pulse(0.6, 0.8, 1, phase) : 0 };
}

/** Left boot planted, right knee down, both hands pushing off the raised thigh. */
export function halfKneel(body: Body, standing: Shape, instep = -1.2): Shape {
  const { rig } = body;
  body.set(standing);
  const node = (name: string) => rig.nodes.get(name)!;
  node('hip').position.set(-0.05, 0.42, 0);
  node('hip').quaternion.copy(turn(0, 0, -0.12));
  node('torso').quaternion.copy(turn(0, 0.12, -0.5));
  node('head').quaternion.copy(turn(0, -0.1, 0.22));
  body.refresh();
  rig.legs[0].solve(new Vector3(0.22, 0.13, -0.14), new Vector3(1, 0.6, -0.15), turn(0, 0.08, 0), 1, true);
  rig.legs[1].solve(new Vector3(-0.3, 0.12, 0.13), new Vector3(1, -0.6, 0.1), turn(0, 0, instep), 1, true);
  const knee = rig.at('shinL');
  rig.arms[0].solve(knee.clone().add(new Vector3(-0.06, 0.15, -0.02)), new Vector3(-1, 0.2, -0.8), turn(0, 0, 1.1), 1, true);
  rig.arms[1].solve(knee.clone().add(new Vector3(-0.02, 0.17, 0.12)), new Vector3(-1, 0, 1), turn(0, 0.5, 1.1), 1, true);
  return body.shape();
}

/** His left boot stays on the road while he comes up over it. */
function plantLeft(body: Body, w: number) {
  const { rig } = body;
  const at = rig.at('footL');
  for (let k = 0; w && k < 3; k++) {
    at.y -= (body.lowest('footL') - 0.006) * w;
    rig.legs[0].solve(at, new Vector3(1, 0.5, -0.15), turn(0, 0.08, 0), w, true);
  }
}

/** From all fours to one knee: the right knee stays down while the left boot swings through under him. */
export function stepThrough(rig: Rig, w: number) {
  const goals = [
    { from: new Vector3(-0.42, 0.115, -0.15), to: new Vector3(0.22, 0.13, -0.14), end: 0, up: 1.6 },
    { from: new Vector3(-0.42, 0.115, 0.15), to: new Vector3(-0.3, 0.12, 0.13), end: -1.2, up: 0 },
  ];
  for (const [i, { from, to, end, up }] of goals.entries()) {
    const k = i ? 0.15 : -0.15;
    const goal = from.lerp(to, w).add(new Vector3(0, 0.1 * Math.sin(w * Math.PI) * (i ? 0 : 1), 0));
    rig.legs[i].solve(goal, new Vector3(1, -1 + up * w, k), turn(0, 0, -2.75 + (end + 2.75) * w), 1, true);
  }
}

/** Seated: a palm on each thigh, just short of the knee. */
function restHands(rig: Rig, weight: number, wide: boolean) {
  for (const [i, arm] of rig.arms.entries()) {
    const side = 'LR'[i],
      k = i ? 1 : -1;
    const hip = rig.at('leg' + side),
      knee = rig.at('shin' + side);
    const along = knee.clone().sub(hip).normalize();
    const goal = hip.clone().lerp(knee, wide ? 1 : 0.62);
    goal.addScaledVector(new Vector3(-along.y, along.x, 0).normalize(), wide ? 0.125 : 0.155).add(new Vector3(0, 0, k * (wide ? 0.05 : 0.015)));
    const pitch = Math.atan2(along.y, along.x);
    const pole = new Vector3(-0.7, -0.35, k * 0.9);
    arm.solve(goal, pole, turn(0, -k * 0.12, Math.PI / 2 - (wide ? 0.4 : 0.12) + pitch), weight, true);
  }
}

/** Both fists on one bar: sink in, heave it back over bent knees, shake at the hardest point, let it down. */
function pry(rig: Rig, t: number) {
  const heave = ease(0.16, 0.52, t) * ease(1, 0.72, t),
    strain = pulse(0.3, 0.56, 0.82, t) * Math.sin(t * tau * 11) * 0.009;
  const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
  const node = (name: string) => rig.nodes.get(name)!;
  node('hip').position.x += 0.03 - 0.16 * heave;
  node('hip').position.y += -0.07 + 0.03 * heave;
  node('hip').quaternion.copy(turn(0, 0, -0.18 + 0.12 * heave));
  node('torso').quaternion.copy(turn(0.05, 0.16 - 0.2 * heave, -0.62 + 0.62 * heave + strain));
  node('head').quaternion.copy(turn(0, 0.06, 0.34 - 0.4 * heave + strain));
  node('hip').updateMatrixWorld(true);
  for (const [i, leg] of rig.legs.entries()) leg.solve(feet[i].at, new Vector3(1, 0.2, i ? 0.25 : -0.25), feet[i].facing, 1, true);
  const chest = rig.at('torso');
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1;
    // The bar rises towards his belt, the right fist leading along it.
    const goal = new Vector3(chest.x + 0.34 + 0.06 * i - 0.06 * heave, 0.6 + 0.09 * i + 0.17 * heave + strain * 2, k * 0.085);
    arm.solve(goal, new Vector3(-0.5, -0.6, k), turn(k * 0.75, -k * 0.55, 0.9), 1, true);
  }
}

/** Bang and ward off clear of the visor. */
function clearFace(rig: Rig) {
  const head = rig.at('head');
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      hand = 'hand' + 'LR'[i],
      at = rig.at(hand);
    const high = ease(head.y - 0.5, head.y - 0.1, at.y);
    if (!high) continue;
    const goal = at.clone();
    goal.z = k * Math.max(Math.abs(goal.z), 0.4);
    goal.y = Math.min(goal.y, head.y - 0.2);
    arm.solve(goal, new Vector3(-0.3, -0.8, k), rig.facing(hand), high, true);
  }
}

/** The heel of each hand in turn: drawn back slowly, driven home at once. */
function pound(rig: Rig, t: number) {
  for (const [i, arm] of rig.arms.entries()) {
    const beat = (2 * t + 0.5 * i) % 1,
      drawn = ease(0.12, 0.6, beat) * (1 - ease(0.7, 0.84, beat)),
      hit = pulse(0.72, 0.86, 1, beat);
    const hand = 'hand' + 'LR'[i];
    const goal = rig.at(hand).add(new Vector3(0.05 * hit - 0.15 * drawn, 0.07 * drawn - 0.03 * hit, 0));
    arm.solve(goal, new Vector3(-0.3, -0.8, i ? 1 : -1), rig.facing(hand), 1, true);
  }
}

function levelHead(rig: Rig, standing: Shape, share: number) {
  const head = rig.nodes.get('head')!;
  head.quaternion.slerp(standing.get('head')!.q, share);
  head.updateMatrixWorld(true);
}

/** Raise the arms, step into the lunge and come back up over the front foot instead of freezing in the lean. */
function recover(rig: Rig, body: Body, standing: Shape, t: number) {
  const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
  const back = ease(0.52, 1, t);
  const legs = body.shape();
  body.blend(standing, 0.2 + 0.66 * Math.max(back, 1 - ease(0, 0.4, t)));
  for (const side of 'LR') {
    // Keep his own legs, then plant them again under the moved hips.
    for (const name of ['leg', 'shin', 'foot']) rig.nodes.get(name + side)!.quaternion.copy(legs.get(name + side)!.q);
  }
  body.refresh();
  const stride = ease(0.12, 0.34, t),
    lift = pulse(0.12, 0.24, 0.36, t);
  for (const [i, leg] of rig.legs.entries()) {
    const goal = feet[i].at.clone();
    if (i) goal.add(new Vector3(0.16 * stride, 0.06 * lift, 0));
    else goal.x -= 0.05 * stride;
    leg.solve(goal, new Vector3(1, 0.2, i ? 0.2 : -0.2), feet[i].facing, 1, true);
  }
}

/** The left arm hangs and swings like the right one instead of being carried level. */
function relaxLeft(rig: Rig, amount: number) {
  const fore = rig.nodes.get('foreArmL')!,
    e = new Euler().setFromQuaternion(fore.quaternion, 'YXZ');
  fore.quaternion.copy(turn(e.x, e.y, Math.max(0.15, e.z - amount)));
  fore.updateMatrixWorld(true);
}
