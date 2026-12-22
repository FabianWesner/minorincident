import { turned } from './infected';
import { ease, pulse, tau, type Movement, type Pose } from './pose';
import { rescue } from './rescue';
import { residents } from './residents';

/** Even bent arms that pump opposite the legs, with the trunk leaning into the run. */
function sprint(t: number, flee = false): Pose {
  const p = residents.run(t),
    swing = Math.cos(t * tau - 0.32),
    look = flee ? pulse(0.1, 0.34, 0.66, t) : 0;
  p.torso[2] -= flee ? 0.34 : 0.28;
  p.torso[1] *= 1.3;
  p.head = [0, -0.1 * swing + 0.55 * look, (p.head?.[2] ?? 0) + (flee ? 0.3 : 0.24)];
  // The kit pass (turnoutPoses.ts) lets the left forearm down again.
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const drive = k * swing;
    // The elbow drives back and stays bent; the glove comes up in front of the vest, never out straight.
    p['arm' + s] = [-0.16 * k, 0, -0.34 + (flee ? 0.66 : 0.56) * drive];
    p['foreArm' + s] = [0.06 * k, 0.24 * k, 1.72 + 0.16 * drive + (s === 'L' ? (flee ? 0.4 : 0.62) : 0)];
    p['hand' + s] = [0, 0, -0.05];
  }
  return p;
}

/** The hit rocks him back with both arms thrown wide before he goes down. */
function struck(movement: Movement): Movement {
  return t => {
    const p = movement(t),
      jolt = pulse(0, 0.16, 0.4, t);
    p.torso[2] += 0.36 * jolt;
    p.torso[0] += 0.16 * jolt;
    p.head[2] += 0.26 * jolt;
    p.armL[0] += 0.7 * jolt;
    p.armR[0] -= 0.7 * jolt;
    return p;
  };
}

/** A blow to the vest: he folds over it with both forearms across the belly, then straightens. */
function winded(t: number): Pose {
  const p = residents.idle(0),
    hit = pulse(0, 0.4, 1, t);
  p.torso[2] -= 0.68 * hit;
  p.torso[1] += 0.1 * hit;
  p.head[2] += 0.2 * hit;
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    p['arm' + s][2] += 0.42 * hit;
    p['foreArm' + s][2] += 0.95 * hit;
    p['foreArm' + s][1] += 0.55 * k * hit;
  }
  return p;
}

/** The counter blow comes home to the resting guard instead of stopping short of it. */
function counter(t: number): Pose {
  const p = rescue['ally-swing'](t),
    guard = residents.idle(0),
    home = ease(0.66, 1, t);
  for (const joint of Object.keys(p)) {
    const to = guard[joint] ?? [0, 0, 0];
    p[joint] = [0, 1, 2, 3, 4, 5].map(i => (p[joint][i] ?? 0) + ((to[i] ?? 0) - (p[joint][i] ?? 0)) * home) as unknown as Pose[string];
  }
  return p;
}

/** The officer's own clips; turnoutPoses.ts carries his falls, crawl and rise. */
export const officer: Record<string, Movement> = {
  run: t => sprint(t),
  'civ-flee': t => sprint(t, true),
  'death-side': struck(turned['death-side']),
  flung: struck(turned.flung),
  hurt: winded,
  'ally-swing': counter,
};
