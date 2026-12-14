import { ease, pulse, tau, type Movement, type Pose } from './pose';

const sides = [
  ['L', -1],
  ['R', 1],
] as const;

/** A weight-bearing leg and a loose knee. Oppose the pelvic tilt with the
 * shoulders. The courier looks toward the next turn before stepping. */
function wait(t: number, turn = 0, lead = turn, settle = turn): Pose {
  const breath = Math.sin(t * tau * 2 - 0.6);
  const shift = Math.sin(t * tau),
    glance = pulse(0.1, 0.23, 0.49, t) - 0.55 * pulse(0.62, 0.73, 0.92, t);
  const p: Pose = {
    hip: [0.04 * shift, -0.035 + 0.032 * shift, 0.012, 0, -0.017 + 0.005 * breath - 0.023 * Math.abs(turn), 0.037 * shift - 0.031 * turn],
    torso: [-0.057 * shift - 0.09 * turn, 0.049 - 0.052 * shift + 0.16 * turn, -0.066 + 0.025 * breath - 0.06 * Math.abs(turn)],
    spine: [-0.022 * shift, 0.048 * lead, 0.017 * breath],
    chest: [0.026 * shift, 0.018 * shift + 0.11 * lead, 0.013 * Math.sin(t * tau * 2 - 1.1)],
    head: [0.053 * glance, 0.25 * glance + 0.43 * lead - 0.09 * settle, 0.03 - 0.032 * breath - 0.06 * glance],
  };
  for (const [s, k] of sides) {
    const lift = Math.max(0, turn * k);
    const hang = Math.sin(t * tau - 0.68);
    const roll = Math.sin(t * tau * 2 - 1.25);
    p['clavicle' + s] = [k * (0.03 * hang - 0.042 * breath), 0.06 * lead, 0.027 * k * shift];
    p['arm' + s] = [0.14 * k, 0.035 * k, -0.31 + k * (0.063 * shift + 0.08) - 0.048 * breath - k * settle * 0.32];
    p['foreArm' + s] = [0.045 * k, 0.09 * k, 0.31 + 0.088 * roll - 0.072 * k * hang + 0.29 * Math.abs(settle)];
    p['hand' + s] = [0.09 * k, 0.07 * hang, -0.116 - 0.065 * roll + 0.13 * k * settle];
    p['leg' + s] = [0.026 * k, -0.105 * k, 0.128 + k * (0.04 * shift + 0.081) + lift * 0.34];
    p['shin' + s] = [0, 0, -0.23 + 0.082 * k * shift - lift * 0.45];
    p['foot' + s] = [0, -0.09 * k, 0.091 - k * 0.067];
  }
  return p;
}

export function stride(t: number, run: number): Pose {
  const beat = t * tau;
  const left = Math.cos(beat - 0.35),
    support = Math.sin(beat - 0.15),
    swing = Math.cos(beat - 0.06);
  // A fast compression followed by a longer rise out of the step.
  const strike = 2 * beat + run * 0.36;
  const settle = Math.sin(strike) + 0.16 * Math.sin(2 * strike - 0.3);
  const lean = 0.118 + 0.226 * run;
  const p: Pose = {
    hip: [
      -0.05 * support,
      -(0.104 + 0.093 * run) * left,
      -0.037,
      0,
      -0.036 + 0.028 * run - (0.018 + 0.031 * run) * settle,
      -support * (0.026 - 0.012 * run),
    ],
    torso: [0.079 * support, (0.177 + 0.144 * run) * left, -lean + 0.035 * settle],
    spine: [-0.024 * support, 0.038 * left, 0.018],
    chest: [0, 0.063 * swing, 0.018 * Math.cos(2 * beat)],
    head: [-0.027 * support, -(0.106 + 0.089 * run) * left, lean * 1.08 + 0.033 - 0.036 * settle],
  };
  for (const [s, k] of sides) {
    const u = (t + (s === 'R' ? 0.5 : 0)) % 1;
    const rise = pulse(0.36 - run * 0.11, 0.675 - run * 0.09, 0.99, u);
    const reach = -k * Math.cos(beat + 0.06);
    p['leg' + s] = [0.022 * k, 0.064 * left, 0.165 + 0.21 * run + (0.456 + 0.302 * run) * reach + rise * (0.21 + 0.22 * run)];
    p['shin' + s] = [0, 0, -0.23 - 0.142 * run - rise * (0.75 + 0.53 * run)];
    p['foot' + s] = [0, -0.1 * k, 0.085 - (0.414 + 0.242 * run) * reach + rise * (0.276 + run * 0.27)];
    // Lead with the shoulder. The forearm folds on the forward swing
    // and the hand opens away from the ribs on the return.
    const forward = k * swing,
      carry = k * Math.cos(beat - 0.62);
    const drive = Math.max(0, forward),
      release = Math.max(0, -carry);
    const lift = k * Math.sin(beat - 0.31);
    p['clavicle' + s] = [k * (0.044 * settle - 0.103 * drive * run), (0.08 + 0.088 * run) * Math.cos(beat + 0.33), 0.061 * forward];
    p['arm' + s] = [
      k * (0.089 - 0.098 * run - 0.107 * release),
      -k * (0.087 + run * (0.267 + 0.162 * drive)),
      -0.264 - 0.041 * run + forward * (0.458 + 0.491 * run) + 0.08 * run * Math.sin(2 * beat + 0.28),
    ];
    p['foreArm' + s] = [
      k * (0.057 + 0.18 * run - 0.116 * lift),
      k * (0.087 + 0.115 * drive),
      0.389 + 0.57 * run + (0.246 + 0.206 * run) * carry + 0.152 * run * drive,
    ];
    p['hand' + s] = [0.118 * lift, k * (0.084 + 0.133 * release), -0.116 + (0.119 + 0.092 * run) * k * Math.cos(beat - 1.04)];
  }
  return p;
}

/** Crank-driven movement. Seat and contact IK own the saddle, pedals and
 * grips. Keep the high-frequency effort in the shoulders, away from the head. */
function cycling(t: number, seated = 1): Pose {
  const stroke = Math.sin(t * tau),
    drive = Math.cos(t * tau),
    pressure = Math.cos(2 * t * tau - 0.45);
  const rebound = Math.sin(t * tau * 2 - 1.26);
  const p: Pose = {
    hip: [0.065 * stroke, 0.065 * drive, 0, -0.013, -0.012 - 0.038 * seated, 0.021 * stroke],
    torso: [-0.024 * stroke, -0.035 * drive, -0.21 - 0.421 * seated - 0.04 * pressure],
    spine: [-0.093 * stroke, -0.106 * drive, -0.054 * pressure],
    chest: [0.053 * stroke, 0.052 * drive, 0.057 + 0.033 * rebound],
    neck: [0, 0.033 * drive, 0.124],
    head: [0.012 * stroke, 0.039 * drive, 0.411 * seated + 0.041 * pressure - 0.02 * rebound],
  };
  for (const [s, k] of sides) {
    p['clavicle' + s] = [0.075 * drive, 0.054 * k * stroke, 0.046 * k * drive];
    p['arm' + s] = [0.093 * k, 0.18 * k, 1.34 + 0.084 * k * drive];
    p['foreArm' + s] = [0.14 * k, 0.08 * k, 0.25 + 0.15 * k * stroke];
    p['hand' + s] = [0.046 * k, 0, -0.31];
    p['leg' + s] = [-0.07 * k, 0, 0.82 + 0.51 * seated + 0.574 * k * stroke];
    p['shin' + s] = [0, 0, -1.47 - 0.43 * k * stroke + 0.338 * k * drive];
    p['foot' + s] = [0, 0, 0.196 - 0.268 * k * drive];
  }
  return p;
}

function transfer(t: number): Pose {
  const on = ease(0, 1, t),
    step = pulse(0, 0.51, 1, t);
  const p = cycling(0.13, on);
  // The near hand takes the bars first and is the last to let go.
  const standing = wait(0.46);
  for (const [side] of sides) {
    const reach = side === 'L' ? ease(0, 0.66, t) : ease(0.12, 0.82, t);
    for (const joint of ['clavicle', 'arm', 'foreArm', 'hand']) {
      const start = standing[joint + side];
      const end = p[joint + side];
      for (const axis of [0, 1, 2] as const) end[axis] = start[axis] + (end[axis] - start[axis]) * reach;
    }
  }
  p.hip = [0.26 * step, 0.34 * step, 0, 0, 0.069 * step, -0.163 * step];
  p.torso = [-0.27 * step, -0.273 * step, -0.17 - 0.48 * on - 0.275 * step];
  p.legR = [-0.92 * step, 0.396 * step, 0.79 * on - 0.696 * step];
  p.shinR = [0, 0, -0.847 * on - 0.66 * step];
  p.legL = [0, 0, 0.88 * on + 0.339 * step];
  p.shinL = [0, 0, -0.96 * on - 0.47 * step];
  return p;
}

// These offsets are measured in the courier's foot bind space. On a
// running stop, drop the forward sole within the first five game ticks.
export const courierGait = { shoe: { toe: 0.166, heel: 0.069, brakeS: 0.075 } };

/** First push and braking step. The mixer blends the upper-body
 * anticipation and weight drop over the continuing stride. The contact
 * pass still owns the foot targets, including a stop in mid-flight. */
function changePace(t: number, departing: boolean): Pose {
  const load = pulse(0, departing ? 0.37 : 0.43, 1, t);
  const reach = pulse(0.27, 0.66, 1, t);
  const dir = departing ? 1 : -1;
  const p = departing ? stride(0.26 + 0.423 * t, 0.42) : wait(0.28);
  p.hip = [-0.058 * load, -0.136 * load, -0.032 * dir, dir * 0.037 * load, -0.018 - 0.049 * load, 0.027 * reach];
  p.torso = [0.091 * reach, 0.127 * dir * load, -0.068 - dir * (0.379 * load - 0.068 * reach)];
  p.chest = [-0.07 * load, 0.066 * dir * reach, -0.088 * dir * reach];
  p.head = [-0.042 * load, -0.083 * dir * load, 0.238 * dir * load - 0.061 * reach];
  if (!departing) {
    for (const [side, k] of sides) {
      p['arm' + side] = [k * (0.114 + 0.172 * load), -0.162 * k, 0.451 * load - 0.16 + k * 0.16 * reach];
      p['foreArm' + side] = [-0.12 * k, -0.05 * k, 0.251 + 0.275 * reach];
      p['leg' + side] = [k * 0.071, 0, 0.341 * load + k * 0.137 * reach];
      p['shin' + side] = [0, 0, -0.597 * load];
      p['foot' + side] = [0, -k * 0.071, 0.223 * load];
    }
  }
  return p;
}

function pivot(t: number, side: number) {
  return wait(0.5, side * pulse(0, 0.4, 1, t), side * pulse(0, 0.24, 0.81, t), side * pulse(0.08, 0.55, 1, t));
}

export const travel: Record<string, Movement> = {
  start: t => changePace(t, true),
  stop: t => changePace(t, false),
  idle: t => wait(t),
  walk: t => stride(t, 0),
  run: t => stride(t, 1),
  'turn-left': t => pivot(t, 1),
  'turn-right': t => pivot(t, -1),
  ride: t => cycling(t),
  mount: t => transfer(t),
  dismount: t => transfer(1 - t),
};
