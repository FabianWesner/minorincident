import { type Group, type Object3D } from 'three';
import { moveFeature, residentExpression } from '../../../render/characters/residentFace';
import { fieldBearing, personalize } from '../../../render/characters/motion/bearing';
import { turned } from '../../../render/characters/motion/infected';
import { residents } from '../../../render/characters/motion/residents';
import { routines } from '../../../render/characters/motion/routines';
import { ease, pulse, tau, type Pose } from '../../../render/characters/motion/pose';

// Distance in metres. Clamp the start and stop plants in world coordinates
// before interpolation so the last planted shoe waits for the trailing one.
export function footfall(distance: number, total: number, cycle: number, right: boolean) {
  const shift = right ? 0.5 : 0;
  const u = distance / cycle - shift + 0.25;
  const start = (Math.floor(u) + shift) * cycle;
  const phase = u - Math.floor(u);
  const a = Math.max(0, Math.min(total, start)),
    b = Math.max(0, Math.min(total, start + cycle));
  const release = Math.max(0.5, 0.25 - start / cycle);
  const land = Math.min(1, 0.25 + (total - start) / cycle);
  const swing = land > release ? (phase - release) / (land - release) : 0;
  return { x: a + (b - a) * ease(0, 1, swing) - distance, lift: 0.108 * (b - a) * pulse(0, 0.428, 1, swing) };
}

function plant(root: Group, right: boolean) {
  const shinKey = right ? 'shinR' : 'shinL';
  const footKey = right ? 'footR' : 'footL';
  const shin = root.getObjectByName(shinKey)!.position;
  const foot = root.getObjectByName(footKey)!.position;
  const a = Math.hypot(shin.x, shin.y),
    b = Math.hypot(foot.x, foot.y);
  const upper = Math.atan2(shin.x, -shin.y),
    lower = Math.atan2(foot.x, -foot.y);
  const y = -shin.y - foot.y;
  // A few older crowd rigs have very short calves. Keep the ankle
  // outside the unreachable circle even at maximum compression.
  function limit(back: number) {
    return y - Math.sqrt(Math.max(0, (a - b) ** 2 - (shin.x + foot.x + back) ** 2));
  }
  function apply(pose: Pose, drop: number, back: number, dx: number, lift: number) {
    const x = shin.x + foot.x + dx + back,
      h = y - drop - lift;
    const knee = -Math.acos(Math.max(-1, Math.min(1, (x * x + h * h - a * a - b * b) / (2 * a * b))));
    const angle = Math.atan2(x, h) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee));
    pose[right ? 'legR' : 'legL'] = [0, 0, angle - upper];
    pose[shinKey] = [0, 0, knee + upper - lower];
    pose[footKey] = [0, 0, lower - angle - knee];
  }
  return { limit, apply };
}

function blend(p: Pose, other: Pose, k: number) {
  for (const name of Object.keys({ ...p, ...other })) {
    const a = p[name] ?? [0, 0, 0],
      b = other[name] ?? [0, 0, 0];
    p[name] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
}

function resident(id: string, clip: string, t: number) {
  const p = (residents[clip] ?? routines[clip])(t);
  personalize(p, id, clip, t);
  fieldBearing(p, id, clip, t);
  return p;
}

/** One release clock drives both costumes. There is intentionally no
 * second mixer advancing the infected again on its partner's update. */
export function performanceAt(root: Group, id: string) {
  const sick = id.startsWith('inf.');
  const nodes: { joint: Object3D; rest: Object3D['position'] }[] = [];
  root.traverse(joint => {
    if ('isBone' in joint) nodes.push({ joint, rest: joint.position.clone() });
  });
  const legs = [plant(root, false), plant(root, true)];
  const length = root.getObjectByName('legR')!.position.y + root.getObjectByName('hip')!.position.y;
  const scale = root.scale.x;
  return (age: number, offset: number, since: number, walk: number, rosa: boolean) => {
    const idle = (age * 0.338 + offset) % 1;
    // Rosa's line begins two seconds into the survivor shot. Plant before
    // the cue and lead the look with the eyes instead of spinning her shoes.
    const stop = rosa ? 1.84 : 5;
    const distance = Math.min(stop, age) * walk;
    const cycle = (0.898 + 0.119 * offset) * length * scale;
    let clip = 'npc-look-around',
      phase = idle;
    let pose: Pose;
    let fold = 0,
      push = 0;
    if (Number.isFinite(since)) {
      // The front arrives at t=0. One elbow catches the fall. The head
      // follows the knees down, then searches for the horizon on the rise.
      const shock = pulse(0, 0.132, 0.49, since);
      fold = ease(0.13, 0.774, since) * ease(1.86, 1.103, since);
      push = pulse(1.09, 1.286, 1.737, since);
      pose = sick ? turned['infected-idle'](idle) : resident(id, clip, idle);
      // Look for neighbours as the wave passes. Stagger the replies and
      // return to breathing once the hand comes down.
      const reply = (since - 1.8 - offset * 0.42) / 1.76;
      if (!sick && reply > 0 && reply < 1) {
        const reaction = offset > 0.46 ? 'npc-wave' : 'npc-glance';
        blend(pose, routines[reaction](reply), ease(0, 0.16, reply) * ease(1, 0.82, reply));
      }
      if (sick) {
        pose.torso[0] += 0.33 * (offset - 0.5);
        pose.armR[2] -= 0.905 * offset;
        pose.foreArmR[2] += 0.51 * offset;
        pose.armL[2] += 0.77 * offset;
        pose.head[1] += 0.563 * (offset - 0.5);
      }
      const brace = residents['npc-cower'](0.64);
      brace.head = [0.11, 0.124, -0.346 + 0.659 * ease(0.949, 1.373, since)];
      brace.torso = [-0.071, 0.22, -0.58 - 0.114 * push];
      brace.armL = [0.341, -0.31, 0.53];
      brace.foreArmL = [-0.27, 0.18, 0.49];
      blend(pose, brace, fold);
      pose.torso[2] += 0.4 * shock;
      pose.armR[2] += 0.57 * shock;
      pose.head[2] += 0.27 * shock;
      if (!sick && since < 1.88) {
        clip = 'infection-rise';
        phase = ease(0.93, 1.88, since);
      }
    } else {
      pose = resident(id, clip, idle);
      if (walk) {
        const beat = (distance / cycle) % 1;
        blend(pose, resident(id, 'npc-walk', (beat + 0.25) % 1), ease(stop + 0.18, stop - 0.38, age));
        pose.head[1] += 0.24;
        if (rosa) {
          const settle = ease(1.63, 2.13, age);
          clip = 'npc-gesture';
          phase = ease(1.903, 4.76, age);
          blend(pose, routines[clip](phase), settle);
          pose.torso[1] += 0.52 * settle;
          pose.head[1] += 0.58 * ease(1.41, 1.9, age);
        }
      }
    }
    const back = length * 0.153 * fold;
    const drop = Math.min(
      legs[0].limit(back),
      legs[1].limit(back),
      length * (0.074 + 0.014 * Math.sin(idle * tau * 2) + 0.368 * fold + 0.026 * push),
    );
    pose.hip = [0, 0, 0, -back, -drop, 0];
    legs.forEach((leg, i) => {
      const step = footfall(distance, walk * stop, cycle, i === 1);
      leg.apply(pose, drop, back, step.x / scale, step.lift / scale);
    });
    const face = residentExpression(clip, phase);
    for (const { joint, rest } of nodes) {
      const angles = pose[joint.name];
      if (angles) joint.rotation.set(angles[0], angles[1], angles[2], 'YXZ');
      if (joint.name === 'hip') joint.position.set(rest.x - back, rest.y - drop, rest.z);
      if (joint.name.startsWith('grove')) moveFeature(joint.name, face, joint.position.copy(rest), joint.scale.setScalar(1));
    }
    return distance;
  };
}
