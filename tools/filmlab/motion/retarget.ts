// Carries a recorded motion of the old courier rig (faces +X) over to a new figure (faces +Z, longer legs, narrower hips, other arms).
//
// Both rigs rest without joint rotations, so a joint's world rotation is its turn since the bind pose. Per joint:
//   new rotation = turn of the old joint * (what brings the new bind direction onto the old one)
// which gives the same limb directions whatever the bind poses are. Then contacts are put back:
//   feet    the sole point that carries the weight keeps its place on the ground, the leg is solved to it
//   grip    while the game holds the bat with two hands, the left palm is solved onto the handle
//   ground  a lying body rests on its own lowest vertices
import { Quaternion, Vector3 } from 'three';

export type Recording = { clip: string; fps: number; speed: number; joints: string[]; rest: number[]; frames: number[][]; notes: Record<string, number[]> };
/** The new figure: joints parent first, bind positions in metres, and skin points to stand on. */
export type Target = { joints: string[]; parents: number[]; bind: number[][]; skin?: Skin };
export type Skin = { position: Float32Array; index: Uint16Array; weight: Float32Array };
export type Motion = {
  clip: string; fps: number; speed: number; seconds: number; joints: string[]; notes: Record<string, number[]>;
  /** Hip position, then a local quaternion per joint. */
  frames: { hip: number[]; turns: number[] }[];
  checks: Record<string, number>;
};
const aims: Record<string, string> = { leg: 'shin', shin: 'foot', arm: 'foreArm', foreArm: 'hand', hand: 'middle', index: 'indexTip', middle: 'middleTip', little: 'littleTip' };
/** Joints that take their parent's correction. */
const like: Record<string, string> = { knee: 'leg', elbow: 'arm', foreArmTwist: 'foreArm', thumb: 'hand', indexTip: 'index', middleTip: 'middle', littleTip: 'little', weaponSocket: 'hand' };
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function retarget(source: Recording, target: Target): Motion {
  const quarter = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2), back = quarter.clone().invert();
  const S = (n: string) => source.joints.indexOf(n), T = (n: string) => target.joints.indexOf(n);
  const place = (row: number[], n: string, out = new Vector3()) => out.fromArray(row, S(n) * 7).applyQuaternion(quarter);
  const turned = (row: number[], n: string, out = new Quaternion()) => out.fromArray(row, S(n) * 7 + 3).premultiply(quarter).multiply(back);
  const bind = target.bind.map(b => new Vector3(...(b as [number, number, number])));
  const offset = bind.map((b, i) => (target.parents[i] < 0 ? b.clone() : b.clone().sub(bind[target.parents[i]])));
  const split = (n: string): [string, string] => (/[LR]$/.test(n) ? [n.slice(0, -1), n.at(-1)!] : [n, '']);
  const fit = target.joints.map(name => {
    const [stem, side] = split(name), from = like[stem] ?? stem, to = aims[from];
    if (!to || S(from + side) < 0 || S(to + side) < 0 || T(to + side) < 0) return new Quaternion();
    const old = place(source.rest, to + side).sub(place(source.rest, from + side)).normalize();
    return new Quaternion().setFromUnitVectors(bind[T(to + side)].clone().sub(bind[T(from + side)]).normalize(), old);
  });
  const restHip = place(source.rest, 'hip'), hipBind = bind[T('hip')];
  const width = bind[T('footL')].x / place(source.rest, 'footL').x;
  const longer = hipBind.y / restHip.y;
  // The shoe as points: heel and ball turn with the foot, the tip with the toe. Same places under both ankles.
  // The tip is where the old gaits roll off: 17 cm in front of the ankle, no height change there in the recording.
  const sole = (side: string) => {
    const foot = place(source.rest, 'foot' + side), toe = place(source.rest, 'toe' + side);
    return { ankle: foot.y, points: [[0, -0.05], [0, toe.z - foot.z], [1, 0.089]].map(([j, z]) => ({ j, at: new Vector3(0, j ? -toe.y : -foot.y, z) })), toe: toe.sub(foot) };
  };
  const soles = { L: sole('L'), R: sole('R') };
  const skin = target.skin, count = skin ? skin.position.length / 3 : 0;
  const shoe: Record<string, number[]> = { L: [], R: [] };
  for (let i = 0; i < count; i++)
    for (const side of ['L', 'R']) {
      let w = 0;
      for (let k = 0; k < 4; k++) if ([T('foot' + side), T('toe' + side)].includes(skin!.index[i * 4 + k])) w += skin!.weight[i * 4 + k];
      if (w > 0.8 && skin!.position[i * 3 + 1] < 0.16) shoe[side].push(i);
    }
  const n = target.joints.length, W = Array.from({ length: n }, () => new Quaternion()), P = Array.from({ length: n }, () => new Vector3());
  const a = new Vector3(), b = new Vector3(), q = new Quaternion();
  const spread = (from = 0) => {
    for (let i = from; i < n; i++) if (target.parents[i] >= 0) P[i].copy(offset[i]).applyQuaternion(W[target.parents[i]]).add(P[target.parents[i]]);
  };
  const vertex = (i: number, out: Vector3) => {
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = skin!.weight[i * 4 + k];
      if (!w) continue;
      const j = skin!.index[i * 4 + k];
      out.addScaledVector(b.fromArray(skin!.position, i * 3).sub(bind[j]).applyQuaternion(W[j]).add(P[j]), w);
    }
    return out;
  };
  const lowest = (list: Iterable<number>) => {
    let y = Infinity;
    for (const i of list) y = Math.min(y, vertex(i, a).y);
    return y;
  };
  // What she sits and lies on: everything but arms and legs.
  const limb = target.joints.map(n => /^(leg|knee|shin|foot|toe|arm|elbow|foreArm|hand|index|middle|little|thumb|pony)/.test(n));
  const trunk = Array.from({ length: Math.ceil(count / 5) }, (_, i) => i * 5).filter(i => !limb[skin!.index[i * 4]]);
  const arms = { L: [] as number[], R: [] as number[] };
  for (let i = 0; i < count; i += 5) {
    const m = /^(arm|foreArm|foreArmTwist|hand|index|middle|little|thumb).*([LR])$/.exec(target.joints[skin!.index[i * 4]]);
    if (m) arms[m[2] as 'L' | 'R'].push(i);
  }
  const every = Array.from({ length: Math.ceil(count / 9) }, (_, i) => i * 9);
  /** Two-bone solve: the middle joint stays in the plane it is in now. Joints in `with` share the turn of the upper or lower bone. */
  const solve = (upper: number, middle: number, end: number, goal: Vector3, turnsWith: [number, number][], towards?: Vector3) => {
    const l1 = offset[middle].length(), l2 = offset[end].length();
    const root = P[upper], reach = goal.clone().sub(root), d = Math.min(reach.length(), (l1 + l2) * 0.998);
    reach.normalize();
    const side = P[middle].clone().sub(root);
    // Knees never fold backwards, also from a straight leg.
    if (towards) side.addScaledVector(towards, l1 * 0.35);
    side.addScaledVector(reach, -side.dot(reach)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const knee = root.clone().addScaledVector(reach, along).addScaledVector(side, out), tip = root.clone().addScaledVector(reach, d);
    const swing1 = new Quaternion().setFromUnitVectors(P[middle].clone().sub(root).normalize(), knee.clone().sub(root).normalize());
    const swing2 = new Quaternion().setFromUnitVectors(P[end].clone().sub(P[middle]).normalize(), tip.clone().sub(knee).normalize());
    W[upper].premultiply(swing1);
    W[middle].premultiply(swing2);
    for (const [j, which] of turnsWith) if (j >= 0) W[j].premultiply(which ? swing2 : swing1);
    spread();
  };
  const pistolTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const frames: Motion['frames'] = [], ground: { L: Map<number, Vector3>; R: Map<number, Vector3> }[] = [];
  const checks: Record<string, number> = {};
  const worst = (k: string, v: number) => (checks[k] = Math.max(checks[k] ?? 0, v));
  const slips: number[] = [];
  source.frames.forEach((row, f) => {
    target.joints.forEach((name, i) => {
      const [stem, side] = split(name);
      if (S(name) >= 0) turned(row, name, W[i]).multiply(fit[i]);
      else W[i].copy(target.parents[i] < 0 ? q.identity() : W[target.parents[i]]);
      if (stem === 'eye') W[i].copy(W[T('head')]);
      void side;
    });
    const hip = place(row, 'hip');
    const ratio = hip.y / restHip.y, upright = smooth(0.62, 0.85, ratio);
    P[T('root')].set(0, 0, 0);
    const h = T('hip');
    // offset of the hip from the root carries the whole translation
    offset[h].set(hip.x * width, hip.y * longer, hipBind.z + hip.z - restHip.z);
    spread();
    if (upright < 1 && skin) {
      // Down on the road her own seat and back decide the height; on the way up they only must not sink.
      const low = lowest(trunk), down = 1 - smooth(0.31, 0.4, hip.y);
      offset[h].y -= low < 0 ? low : low * down;
      spread();
    }
    for (let pass = 0; pass < 2; pass++) {
        for (const side of ['L', 'R'] as const) {
          const { points, toe, ankle } = soles[side], foot = T('foot' + side), tip = T('toe' + side);
          const was = place(row, 'foot' + side), turnF = turned(row, 'foot' + side, new Quaternion()), turnT = turned(row, 'toe' + side, new Quaternion());
          const old = points.map(p => (p.j ? toe.clone().applyQuaternion(turnF).add(p.at.clone().applyQuaternion(turnT)) : p.at.clone().applyQuaternion(turnF)));
          const low = Math.min(...old.map(o => o.y + was.y));
          // Weight of each sole point: the lowest carries.
          const w = old.map(o => Math.exp(-(o.y + was.y - low) / 0.006)), sum = w[0] + w[1] + w[2];
          const mine = points.map(p => {
            // The same point under the new shoe, whose sole is flat at rest height 0.
            const base = p.j ? bind[tip] : bind[foot], out = p.at.clone().setY(-base.y);
            if (p.j) out.set(-offset[tip].x, out.y, p.at.z + toe.z - offset[tip].z);
            return p.j ? offset[tip].clone().applyQuaternion(W[foot]).add(out.applyQuaternion(W[tip])) : out.applyQuaternion(W[foot]);
          });
          const goal = new Vector3();
          points.forEach((_, i) => goal.addScaledVector(old[i].clone().sub(mine[i]), w[i] / sum));
          goal.add(was);
          goal.x += (width - 1) * place(source.rest, 'foot' + side, a).x;
          // Stretched out on the road, longer legs reach further.
          if (upright < 1) goal.z += (goal.z - P[h].z) * (longer - 1) * 1.6 * (1 - upright);
          void ankle;
          // Exact height from the real sole.
          const keep = P[foot].clone();
          P[foot].copy(goal);
          P[tip].copy(offset[tip]).applyQuaternion(W[foot]).add(goal);
          if (skin) goal.y += Math.max(0, low < 0.012 ? 0 : low) - lowest(shoe[side]);
          P[foot].copy(keep);
          spread();
          worst('legStretch', goal.distanceTo(P[T('leg' + side)]) / (offset[T('shin' + side)].length() + offset[foot].length()));
          solve(T('leg' + side), T('shin' + side), foot, goal, [[T('knee' + side), 0]], new Vector3(0, 0, 1).applyQuaternion(W[h]));
          // The helper joint sits halfway between thigh and shin.
          const knee = T('knee' + side);
          if (knee >= 0) W[knee].copy(W[T('leg' + side)]).slerp(W[T('shin' + side)], 0.5);
          spread();
        }
    }
    if (upright < 1 && skin) {
      // Lying: thick arms and big fists reach below the back. Each one is lifted until it lies on the road, elbow upwards.
      for (const side of ['L', 'R'] as const) {
        const upper = T('arm' + side), fore = T('foreArm' + side), hand = T('hand' + side), twist = T('foreArmTwist' + side);
        if (upper < 0 || fore < 0 || hand < 0 || !arms[side].length) continue;
        for (let k = 0; k < 6; k++) {
          const low = lowest(arms[side]);
          if (low > -0.004) break;
          worst('armLiftedCm', -low * 100);
          solve(upper, fore, hand, P[hand].clone().setY(P[hand].y - low), twist >= 0 ? [[twist, 1]] : [], new Vector3(0, 1.5, 0));
        }
      }
      if (hip.y < 0.31) checks.lyingHipCm = +(P[h].y * 100).toFixed(1);
    }
    let hold = 0;
    // A pistol belongs along the forearm, with the grip across the palm. Today's mitten hand hangs down from the gun instead.
    if (source.clip === 'pistol') {
      const R = T('weaponSocketR'), hand = T('handR'), upper = T('armR');
      const grip = P[R].clone(), length = offset[T('foreArmR')].length() + offset[hand].length();
      const delta = W[hand].clone().multiply(pistolTurn).multiply(W[hand].clone().invert());
      target.joints.forEach((name, j) => /^(hand|index|middle|little|thumb|weaponSocket).*R$/.test(name) && W[j].premultiply(delta));
      spread();
      // The hand is now part of the reach, so the elbow keeps a natural bend.
      const goal = grip.sub(offset[R].clone().applyQuaternion(W[hand])), from = goal.clone().sub(P[upper]), far = from.length();
      goal.copy(P[upper]).addScaledVector(from.normalize(), Math.min(far, length * 0.93));
      solve(upper, T('foreArmR'), hand, goal, [], new Vector3(-0.6, -2.4, -0.4));
    }
    // Two hands on the bat, wherever the game puts them there.
    if (source.clip === 'bat') {
      const grip = new Vector3(0, 0, 0.082).applyQuaternion(turned(row, 'weaponSocketR', q)).add(place(row, 'weaponSocketR'));
      // Her old arms were too short: the wrist never comes closer than 10 cm. The new ones reach.
      const weight = 1 - smooth(0.12, 0.3, grip.distanceTo(place(row, 'handL', a)));
      hold = weight;
      if (weight > 0) {
        const R = T('weaponSocketR'), L = T('weaponSocketL'), hand = T('handL');
        const point = new Vector3(0, 0, 0.085), handle = new Vector3();
        // The palm lies across the handle: the knuckle line of the left hand along the bat.
        const line = new Vector3(0, 0, 1).applyQuaternion(W[hand]), bat = new Vector3(0, 0, 1).applyQuaternion(W[R]);
        const turnHand = (side: string, by: Quaternion) => {
          target.joints.forEach((name, j) => /^(hand|index|middle|little|thumb|weaponSocket)/.test(name) && name.endsWith(side) && W[j].premultiply(by));
          spread();
        };
        turnHand('L', new Quaternion().slerp(new Quaternion().setFromUnitVectors(line, bat), weight));
        /** Rolls a hand round the handle until it continues the forearm; the bat keeps its direction. */
        const settle = (side: string) => {
          const j = T('hand' + side), flat = (v: Vector3) => v.addScaledVector(bat, -v.dot(bat)).normalize();
          const is = flat(offset[T('middle' + side)].clone().applyQuaternion(W[j])), want = flat(P[j].clone().sub(P[T('foreArm' + side)]));
          const angle = Math.atan2(is.clone().cross(want).dot(bat), is.dot(want));
          turnHand(side, new Quaternion().setFromAxisAngle(bat, angle * (side === 'L' ? 0.8 : 0.3) * weight));
        };
        const wrist = P[R].clone();
        settle('R');
        solve(T('armR'), T('foreArmR'), T('handR'), wrist.sub(offset[R].clone().applyQuaternion(W[T('handR')])), []);
        settle('L');
        let palm = offset[L].clone().applyQuaternion(W[hand]);
        const free = P[hand].clone(), shoulder = T('armL');
        const reach = (offset[T('foreArmL')].length() + offset[hand].length()) * 0.97;
        // Out of reach for the left arm: the right hand gives way, which also takes the stiffness out of its elbow.
        for (let k = 0; k < 12; k++) {
          handle.copy(point).applyQuaternion(W[R]).add(P[R]);
          const from = handle.clone().sub(palm).sub(P[shoulder]), over = Math.max(0, from.length() - reach);
          const move = from.normalize().multiplyScalar(-over);
          // The knob stays in front of her shirt.
          const knob = new Vector3(0, 0, -0.07).applyQuaternion(W[R]).add(P[R]), away = knob.sub(P[T('chest')]).setY(0), near = 0.17 - away.length();
          if (near > 0) move.addScaledVector(away.normalize(), near);
          if (move.length() < 0.001) break;
          solve(T('armR'), T('foreArmR'), T('handR'), P[T('handR')].clone().addScaledVector(move, weight), []);
        }
        handle.copy(point).applyQuaternion(W[R]).add(P[R]);
        for (let k = 0; k < 3; k++) {
          solve(T('armL'), T('foreArmL'), hand, handle.clone().sub(palm).lerp(free, 1 - weight), []);
          if (k < 2) settle('L');
          palm = offset[L].clone().applyQuaternion(W[hand]);
        }
        if (weight > 0.98) worst('gripGapCm', P[L].distanceTo(handle) * 100);
      }
    }
    for (const side of ['L', 'R']) {
      const hand = T('hand' + side), fore = T('foreArm' + side), twist = T('foreArmTwist' + side), sign = side === 'R' ? 1 : -1;
      if (twist >= 0) {
        // Half of the wrist's roll sits in the middle of the forearm, or the wrist wrings like a cloth.
        const axis = offset[hand].clone().normalize(), rel = W[fore].clone().invert().multiply(W[hand]);
        if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
        const roll = 2 * Math.atan2(rel.x * axis.x + rel.y * axis.y + rel.z * axis.z, rel.w);
        W[twist].copy(W[fore]).multiply(q.setFromAxisAngle(axis, roll / 2));
      }
      const closed = side === 'R' ? Number(source.clip === 'bat' || source.clip === 'pistol') : hold;
      if (!closed) continue;
      for (const finger of ['index', 'middle', 'little']) {
        const base = T(finger + side), tip = T(finger + 'Tip' + side), trigger = source.clip === 'pistol' && finger === 'index';
        const curl = (degrees: number) => W[hand].clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (sign * degrees * Math.PI) / 180));
        if (base >= 0) W[base].slerp(curl(trigger ? 30 : 78), closed);
        if (tip >= 0) W[tip].slerp(curl(trigger ? 75 : 165), closed);
      }
      const thumb = T('thumb' + side);
      if (thumb >= 0) W[thumb].slerp(W[hand].clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (sign * 35 * Math.PI) / 180)), closed);
    }
    spread();
    if (skin) {
      const now = { L: new Map<number, Vector3>(), R: new Map<number, Vector3>() };
      let low = Infinity;
      if (upright === 1)
        for (const side of ['L', 'R'] as const)
          for (const i of shoe[side]) {
            const v = vertex(i, new Vector3());
            low = Math.min(low, v.y);
            if (v.y < 0.004) now[side].set(i, v);
          }
      if (low < Infinity) worst('sunkMm', -low * 1000);
      const last = ground.at(-1);
      if (last && source.clip !== 'fall')
        for (const side of ['L', 'R'] as const) {
          const moved: number[] = [];
          for (const [i, v] of now[side]) {
            const p = last[side].get(i);
            if (p) moved.push(Math.hypot(v.x - p.x, v.z - p.z + source.speed / source.fps) * 1000);
          }
          if (moved.length > 3) slips.push(moved.sort((x, y) => x - y)[moved.length >> 1]);
        }
      ground.push(now);
      if (upright < 1) worst('bodySunkMm', -lowest(every) * 1000);
    }
    frames.push({
      hip: P[h].toArray(),
      turns: W.flatMap((w, i) => (target.parents[i] < 0 ? w.toArray() : W[target.parents[i]].clone().invert().multiply(w).normalize().toArray())),
    });
    void f;
  });
  slips.sort((x, y) => x - y);
  if (slips.length) {
    checks.slideMedianMmPerFrame = slips[slips.length >> 1];
    checks.slideP95MmPerFrame = slips[Math.floor(slips.length * 0.95)];
  }
  for (const k in checks) checks[k] = +checks[k].toFixed(3);
  return { clip: source.clip, fps: source.fps, speed: source.speed, seconds: frames.length / source.fps, joints: target.joints, notes: source.notes, frames, checks };
}
