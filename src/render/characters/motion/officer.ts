import { turned } from './infected';
import { pulse, tau, type Movement, type Pose } from './pose';
import { residents } from './residents';
import { soldier } from './soldier';

/** Even bent arms that pump opposite the legs, with the trunk leaning into the run. */
function sprint(t: number, flee = false): Pose {
  const p = residents.run(t),
    swing = Math.cos(t * tau - 0.32),
    look = flee ? pulse(0.1, 0.34, 0.66, t) : 0;
  p.torso[2] -= flee ? 0.2 : 0.14;
  p.torso[1] *= 1.3;
  p.head = [0, -0.1 * swing + 0.55 * look, (p.head?.[2] ?? 0) + (flee ? 0.18 : 0.1)];
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const drive = k * swing * (flee ? 0.8 : 0.6);
    p['arm' + s] = [-0.14 * k, 0, -0.24 + drive];
    p['foreArm' + s] = [0.06 * k, 0, 1.3 + 0.2 * drive];
    p['hand' + s] = [0, 0, -0.05];
  }
  return p;
}

/** The hit rocks him back first, then the drop is spread over the middle of the track. */
function struck(movement: Movement): Movement {
  const keys = [
    [0, 0],
    [0.14, 0.2],
    [0.42, 0.37],
    [0.72, 0.6],
    [1, 1],
  ];
  return t => {
    let k = 0;
    while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
    const [a, from] = keys[k],
      [b, to] = keys[k + 1];
    const p = movement(from + ((to - from) * (t - a)) / (b - a)),
      jolt = pulse(0, 0.13, 0.42, t);
    p.torso[2] += 0.3 * jolt;
    p.head[2] += 0.24 * jolt;
    p.armL[0] += 0.5 * jolt;
    p.armR[0] -= 0.5 * jolt;
    return p;
  };
}

/** The officer's own clips. He rises and crawls on planted hands like the guardsman. */
export const officer: Record<string, Movement> = {
  crawl: soldier.crawl,
  'infection-rise': soldier['infection-rise'],
  run: t => sprint(t),
  'civ-flee': t => sprint(t, true),
  'death-side': struck(turned['death-side']),
  flung: struck(turned.flung),
};
