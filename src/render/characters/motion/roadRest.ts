import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { partLows } from '../fallGround';
import { ease } from './pose';
import { puppet } from './slightAlpha';

/**
 * Whatever a figure wears on its head or back, a dead body lies on its trunk. This pass measures trunk, head and limbs of every
 * lying pose against the road. Where one of them hangs in the air it lays the trunk down flat, lets the neck give way to the hair
 * and drops the limbs joint by joint; a pose that already rests stays as it is. The fall takes the difference on while the spine
 * comes down, and a rise loses it again. Runs once per loaded bake, after all other falls.
 */
const last = framesPerClip - 1;
const falls = ['die', 'knockdown', 'flung', 'death-back', 'death-side', 'death-crumple', 'infection-collapse'];
const rises = ['get-up', 'infection-rise'];
/** Height (m) of a resting surface, and what still counts as lying: the trunk and a foot. */
const contact = 0.004,
  trunkGap = 0.025,
  limbGap = 0.045;
/** How deep (m) thick hair flattens under a lying head. */
const hair = 0.022;
/** The same for the cloth of a skirt or an apron, which the thighs carry, and for the upper arm under a body on its side. */
const lap = 0.04;
/** How deep a knee or an elbow may go while the hand or foot beyond it comes down. */
const buried = 0.02;
const up = new Vector3(0, 1, 0);
const sides = ['L', 'R'];

/** Lays a skirt or an apron over the legs of one row, which starts at `base` (motion/apron.ts). */
export type ClothLayer = (matrices: Float32Array, base: number) => void;

export function restOnRoad(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, names: readonly string[], cloth?: ClothLayer): void {
  if (!clip.binds || ['hip', 'torso', 'head', 'footL', 'handL'].some(name => !clip.parts.includes(name))) return;
  const rig = puppet(clip, matrices),
    lows = partLows({ ...clip, matrices }, geometry),
    hip = rig.nodes.get('hip')!,
    joints = [...rig.nodes.keys()],
    group = (test: RegExp) => clip.parts.flatMap((name, i) => (test.test(name) ? [i] : [])),
    trunk = group(/^(hip|torso)$/),
    head = group(/^(head|jaw|grove)/),
    soft = group(/^(leg[LR]|arm[LR]|backpackSocket)$/),
    spin = new Quaternion(),
    parent = new Quaternion(),
    axis = new Vector3(),
    unused = new Vector3(),
    none = new Quaternion();
  let frame = 0;
  const store = () => {
    rig.store(frame);
    cloth?.(matrices, frame * clip.parts.length * 16);
  };
  const lowest = (parts: readonly number[]) => {
    store();
    const all = lows(frame, parts);
    return parts.reduce((low, part) => Math.min(low, all[part]), Infinity);
  };
  /** How far the body stands on something else than its trunk. */
  const stuck = (press: number) => Math.max(0, lowest(trunk) - trunkGap - ground(press));
  /** Lowest point of the whole body, with the hair pressed in by `press`. Up to `depth`, no knee, elbow or tuft that is stuck under it
   * holds the trunk off the road: a hidden tip in the ground is better than a body in the air. */
  const ground = (press: number, depth = 0) => {
    store();
    const all = lows(frame),
      low = all.reduce((low, y, part) => Math.min(low, head.includes(part) ? y + press : soft.includes(part) ? y + (press * lap) / hair : y), Infinity),
      body = trunk.reduce((low, part) => Math.min(low, all[part]), Infinity) - trunkGap;
    return low + Math.min(depth, Math.max(0, body - low));
  };
  /** Turn a joint about a world axis. */
  const swing = (joint: string, about: Vector3, angle: number) => {
    const node = rig.nodes.get(joint)!;
    if (node.parent) node.parent.matrixWorld.decompose(unused, parent, axis);
    else parent.identity();
    spin.setFromAxisAngle(about, angle).multiply(parent);
    node.quaternion.premultiply(spin.premultiply(parent.invert()));
    hip.updateMatrixWorld(true);
  };
  /** Tip a limb about the level axis across `along` by the smallest angle that brings `end` down to the road, or `parts` out of it.
   * What cannot get out, like an arm under the body, stays as high as it gets. */
  const level = (joint: string, along: Vector3, parts: readonly number[], end: readonly number[], most: number) => {
    const about = new Vector3(-along.z, 0, along.x);
    if (about.lengthSq() < 1e-6 || !Number.isFinite(lowest(parts) + lowest(end))) return;
    about.normalize();
    const node = rig.nodes.get(joint)!,
      start = node.quaternion.clone(),
      raise = lowest(parts) < -buried;
    const at = (angle: number) => {
      node.quaternion.copy(start);
      swing(joint, about, raise ? angle : -angle);
      return raise ? -contact - lowest(parts) : Math.min(lowest(end), lowest(parts) + buried) - contact;
    };
    let a = 0,
      b = most,
      miss = at(0),
      nearest = 0;
    for (let step = 1; step <= 8 && miss > 0; step++) {
      const angle = (most * step) / 8,
        left = at(angle);
      if (left < miss) {
        miss = left;
        nearest = angle;
      }
      if (left <= 0) {
        b = angle;
        break;
      }
      a = angle;
    }
    if (miss <= 0 && nearest)
      for (let i = 0; i < 6; i++) {
        const middle = (a + b) / 2;
        if (at(middle) > 0) a = middle;
        else b = middle;
        nearest = b;
      }
    at(nearest);
  };
  const reach = (from: string, to: string) => rig.at(to).sub(rig.at(from));
  const setDown = () => {
    hip.position.y -= lowest(trunk) - contact;
    hip.updateMatrixWorld(true);
  };

  /** Lay the pose of `frame` down. False if it lies already. */
  const layDown = (always = false): boolean => {
    if (!always && lowest(trunk) < trunkGap && ['footL', 'footR'].every(name => lowest(group(new RegExp('^' + name))) < limbGap)) return false;
    // Seat and shoulders both rest: tip the spine until neither end hangs in the air.
    const chest = group(/^torso$/),
      seat = group(/^hip$/);
    const waist = rig.nodes.get('torso')!;
    let room = 0.35 + Math.max(0, Math.abs(Math.asin(reach('hip', 'torso').normalize().y)) - 0.35);
    for (let round = 0; round < 3; round++) {
      setDown();
      const [a, b] = [lowest(seat), lowest(chest)];
      if (Math.abs(a - b) < 0.01 || !Number.isFinite(a + b)) break;
      const spine = reach('hip', 'torso').setY(0).normalize(),
        about = new Vector3(-spine.z, 0, spine.x),
        start = hip.quaternion.clone(),
        bent = waist.quaternion.clone();
      let best = Infinity,
        angle = 0,
        straight = 0;
      const tilt = (by: number) => {
        hip.quaternion.copy(start);
        swing('hip', about, by);
        return lowest(seat) - lowest(chest);
      };
      // A back bent double over the seat gives way as well.
      for (const unbend of [0, 0.5, 1]) {
        if (best < 0.06) break;
        waist.quaternion.copy(bent).slerp(none, unbend);
        let from = -room,
          to = room;
        const rising = tilt(to) > tilt(from);
        for (let i = 0; i < 7; i++) {
          const middle = (from + to) / 2;
          if (tilt(middle) > 0 === rising) to = middle;
          else from = middle;
        }
        const by = Math.abs(to) < Math.abs(from) ? to : from,
          miss = Math.abs(tilt(by)) + 0.03 * unbend;
        if (miss < best) [best, angle, straight] = [miss, by, unbend];
      }
      room -= Math.abs(angle);
      waist.quaternion.copy(bent).slerp(none, straight);
      tilt(angle);
    }
    setDown();
    const front = new Vector3(1, 0, 0).applyQuaternion(rig.facing('torso')),
      prone = ease(0.3, 0.8, -front.y);
    // The neck gives way until the hair lies on the road. A big knot goes beside the head: the face turns away from it.
    const skull = rig.nodes.get('head')!,
      upright = skull.quaternion.clone();
    let least = Infinity,
      settled = upright;
    if (lowest(head) < -hair || lowest(head) > trunkGap)
      for (const roll of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]) {
        if (0.015 * roll * roll >= least) break;
        skull.quaternion.copy(upright);
        hip.updateMatrixWorld(true);
        const neck = up.clone().applyQuaternion(rig.facing('head'));
        swing('head', neck, roll);
        const about = new Vector3(-neck.z, 0, neck.x);
        if (about.lengthSq() < 1e-6) continue;
        about.normalize();
        const deep = lowest(head) < -hair;
        for (let nod = 0; nod <= (deep ? 1.01 : 0.61); nod += 0.1) {
          if (nod) swing('head', about, deep ? 0.1 : -0.1);
          const low = lowest(head),
            cost = 2 * Math.max(0, -hair - low) + 0.6 * Math.max(0, low - contact) + 0.015 * roll * roll + 0.03 * nod * nod;
          if (cost < least) [least, settled] = [cost, skull.quaternion.clone()];
          if (deep ? low >= -hair : low <= contact) break;
        }
      }
    skull.quaternion.copy(settled);
    hip.updateMatrixWorld(true);
    for (const [i, side] of sides.entries()) {
      const part = (names: string) => group(new RegExp('^(' + names + ')' + side + '$'));
      const [thigh, shin, foot] = ['leg', 'shin', 'foot'].map(name => name + side),
        opposite = sides[1 - i];
      const lay = (straight: boolean) => {
        if (straight) for (const name of [thigh, shin]) rig.nodes.get(name)!.quaternion.slerp(none, 0.85);
        hip.updateMatrixWorld(true);
        // On the side, the upper leg slides off the lower one, forwards.
        const apart = reach('foot' + opposite, foot);
        if (rig.at(thigh).y > rig.at('leg' + opposite).y + 0.04 && Math.hypot(apart.x, apart.z) < 0.2) {
          const line = reach(thigh, foot);
          swing(thigh, up, Math.sign(line.z * front.x - line.x * front.z) * 0.35);
        }
        // Face down, the instep lies on the road, not the toes.
        if (prone) {
          const toes = new Vector3(1, 0, 0).applyQuaternion(rig.facing(foot)),
            line = reach(shin, foot).normalize(),
            about = toes.clone().cross(line);
          if (about.lengthSq() > 0.01) swing(foot, about.normalize(), Math.min(0.9, toes.angleTo(line)) * prone);
        }
        level(thigh, reach(thigh, foot), part('shin|foot|toes'), part('shin|foot|toes'), 1.2);
        level(shin, reach(shin, foot), part('shin|foot|toes'), part('foot|toes'), 1.2);
        level(foot, new Vector3(1, 0, 0).applyQuaternion(rig.facing(foot)), part('foot|toes'), part('foot|toes'), 0.6);
        return settle();
      };
      const settle = () => ({
        gap: Math.abs(lowest(part('foot|toes')) - contact) + Math.max(0, -lowest(part('shin|foot|toes'))),
        pose: rig.pose([thigh, shin, foot]),
      });
      // A leg folded under the body cannot come to rest as it is: stretch it out.
      const posed = settle();
      let best = lay(false);
      if (best.gap > limbGap) {
        rig.blend(posed.pose, 1);
        const stretched = lay(true);
        if (stretched.gap < best.gap) best = stretched;
        if (posed.gap < best.gap) best = posed;
        rig.blend(best.pose, 1);
      }
      const [arm, foreArm, hand] = ['arm', 'foreArm', 'hand'].map(name => name + side),
        whole = part('arm|foreArm|hand');
      level(arm, reach(arm, hand), whole, whole, 1);
      if (lowest(whole) < -buried) {
        // The arm he lies on comes out from under him.
        const stuck = rig.pose([arm]);
        let deepest = lowest(whole),
          out = 0;
        for (let k = -7; k <= 7; k++) {
          rig.blend(stuck, 1);
          swing(arm, up, k * 0.2);
          const low = Math.min(0, lowest(whole)) - 0.01 * Math.abs(k * 0.2);
          if (low > deepest) [deepest, out] = [low, k * 0.2];
        }
        rig.blend(stuck, 1);
        swing(arm, up, out);
        level(arm, reach(arm, hand), whole, whole, 0.6);
      }
      level(foreArm, reach(foreArm, hand), part('foreArm|hand'), part('hand'), 1);
    }
    return true;
  };

  /** Whoever goes on all fours by nature has nowhere to fall from. */
  rig.rest();
  hip.updateMatrixWorld(true);
  const alreadyDown = reach('hip', 'head').normalize().y < 0.77;
  /** Such a body does not rear up and topple like a standing one: arms and legs give way and it sinks onto its belly. */
  const sinkDown = (first: number, rising: boolean) => {
    const size = clip.parts.length * 16,
      limbs = joints.filter(name => /^(arm|foreArm|hand|leg|shin|foot)/.test(name));
    rig.load(first + (rising ? 0 : last));
    const limp = rig.pose(limbs);
    const from = rising ? last : 0,
      stance = matrices.slice((first + from) * size, (first + from + 1) * size);
    rig.load(first + from);
    const start = { pose: rig.pose(joints), at: hip.position.clone() };
    // Each death leaves the limbs a little differently, as its authored end does.
    rig.blend(limp, 0.45);
    layDown(true);
    const end = { pose: rig.pose(joints), at: hip.position.clone() };
    const depth = stuck(hair);
    matrices.set(stance, (first + from) * size);
    for (let f = 0; f <= last; f++) {
      if (f === from) continue;
      const t = f / last,
        w = rising ? 1 - ease(0.15, 0.9, t) : ease(0, 0.6, t);
      frame = first + f;
      rig.load(first + from);
      rig.blend(start.pose, 1);
      rig.blend(end.pose, w);
      hip.position.lerpVectors(start.at, end.at, w);
      hip.updateMatrixWorld(true);
      hip.position.y += Math.max(0, contact - ground(hair, depth * w));
      store();
    }
  };

  // Several clips end in the same pose, or start from it.
  const solved: { row: Float32Array; turns: Map<string, Quaternion> | undefined }[] = [];
  const same = (a: Float32Array, b: Float32Array) => a.every((v, i) => i % 16 > 11 || Math.abs(v - b[i]) < 0.002);
  for (const name of [...falls, ...rises]) {
    const first = names.indexOf(name) * framesPerClip,
      rising = rises.includes(name);
    if (first < 0) continue;
    frame = first + (rising ? 0 : last);
    if (alreadyDown) {
      sinkDown(first, rising);
      continue;
    }
    const kept = matrices.slice(frame * clip.parts.length * 16, (frame + 1) * clip.parts.length * 16);
    rig.load(frame);
    const before = rig.pose(joints),
      spine = reach('hip', 'head');
    let known = solved.find(({ row }) => same(row, kept));
    if (!known) {
      const moved = layDown();
      known = {
        row: kept,
        turns: moved ? new Map(joints.map(joint => [joint, rig.nodes.get(joint)!.quaternion.clone().multiply(before.get(joint)!.invert())])) : undefined,
      };
      solved.push(known);
      matrices.set(kept, frame * clip.parts.length * 16);
    }
    const { turns } = known;
    if (!turns) continue;
    // Each row takes on as much of it as its spine has come down.
    const share = Array.from({ length: framesPerClip }, (_, f) => {
      rig.load(first + f);
      return 1 - ease(0.2, 1.1, reach('hip', 'head').angleTo(spine));
    });
    share[rising ? 0 : last] = 1;
    for (let i = 1; i <= last; i++)
      if (rising) share[i] = Math.min(share[i], share[i - 1]);
      else share[last - i] = Math.min(share[last - i], share[last - i + 1]);
    for (let round = 0; round < (rising ? 8 : 3); round++)
      share.splice(0, framesPerClip, ...share.map((v, f) => (f && f < last ? (share[f - 1] + 2 * v + share[f + 1]) / 4 : v)));
    // The lying row comes first: only what is stuck there may go into the road on the way down, never a foot she still stands on.
    let depth = 0;
    const lying = rising ? 0 : last;
    for (const f of [lying, ...share.keys()].filter((f, i) => !i || f !== lying)) {
      const w = share[f];
      if (!w) continue;
      frame = first + f;
      rig.load(frame);
      const held = ground(hair * w);
      for (const [joint, by] of turns) {
        spin.identity().slerp(by, w);
        rig.nodes.get(joint)!.quaternion.premultiply(spin);
      }
      hip.updateMatrixWorld(true);
      if (f === lying) depth = stuck(hair);
      hip.position.y += held + (contact - held) * w - ground(hair * w, depth * w);
      store();
    }
  }
}
