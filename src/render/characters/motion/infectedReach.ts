import { carriageOf } from './carriage';
import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import type { CharacterRig } from '../rig';
import { ease, pulse } from './pose';

// Aim from the actual upper and lower arm vectors. Several of the
// imported rigs have a swept shoulder and a very short wrist. A fixed
// elbow angle sends the fingers past the face on one and down on another.
const target = new Vector3(),
  current = new Vector3();
const parent = new Quaternion(),
  delta = new Quaternion(),
  angles = new Euler();
function direct(joint: Object3D, child: Object3D, y: number, z: number, blend: number, forward = 1) {
  target.set(forward, y, z).normalize().applyQuaternion(delta.copy(parent).invert());
  if (child.matrixAutoUpdate) current.copy(child.position);
  else current.setFromMatrixPosition(child.matrix);
  current.normalize().applyQuaternion(joint.quaternion);
  delta.setFromUnitVectors(current, target).multiply(joint.quaternion);
  joint.quaternion.slerp(delta, blend);
  parent.multiply(joint.quaternion);
}

/** InfectedMoves supplies the windup (0 to .5) and 27-tick recovery.
 * Keep its root clearance and leg corrections. The leading arm reaches
 * first, the far hand folds in as the head follows on the recovery. */
export function streetReach(rig: CharacterRig, t: number) {
  const coil = pulse(0, 0.29, 0.49, t),
    drive = ease(0.283, 0.5, t) * ease(0.902, 0.584, t);
  const close = pulse(0.49, 0.626, 0.856, t);
  const { hip, torso, head } = rig;
  torso.quaternion.premultiply(
    delta.setFromEuler(angles.set(0.091 * coil, -0.256 * coil + 0.087 * drive, 0.116 * coil - 0.332 * drive, 'YXZ')),
  );
  head.quaternion.premultiply(
    delta.setFromEuler(angles.set(-0.104 * coil, 0.143 * coil - 0.158 * close, 0.19 * drive - 0.24 * close, 'YXZ')),
  );
  for (const side of ['L', 'R'] as const) {
    const k = side === 'L' ? -1 : 1;
    const weight = ease(k < 0 ? 0.29 : 0.236, 0.5, t) * ease(k < 0 ? 0.878 : 0.94, 0.584, t);
    const arm = rig[`arm${side}`],
      fore = rig[`foreArm${side}`],
      hand = rig[`hand${side}`];
    arm.quaternion.premultiply(delta.setFromEuler(angles.set(-0.216 * k * coil, 0, (k < 0 ? 0.36 : -0.18) * coil, 'YXZ')));
    parent.multiplyQuaternions(hip.quaternion, torso.quaternion);
    direct(arm, fore, -0.084 + 0.098 * k - 0.25 * close, k * (0.074 + 0.303 * close), weight);
    direct(fore, hand, 0.137 + 0.083 * k + 0.19 * close, -k * (0.166 + 0.431 * close), weight);
  }
}

/** Pose only the generic strike channel. Named Alpha attacks have their
 * own clocks and full-body tracks. The ground attacker keeps a support arm. */
export function infectedReach(model: string) {
  const strike = carriageOf(model)[3];
  if (strike === 'authored') return undefined;
  if (strike === 'reach') return streetReach;
  const guard = strike === 'shield';
  const low = strike === 'crawl';
  const broad = strike === 'brace';
  const howler = strike === 'scream';
  const downward = strike === 'low';
  const side = guard ? -1 : 1;
  return (rig: CharacterRig, t: number) => {
    const coil = pulse(0, 0.307, 0.492, t);
    const drive = ease(0.31, 0.5, t) * ease(0.906, 0.574, t);
    const swing = pulse(0.49, 0.644, 0.947, t);
    const { hip, torso, head } = rig;
    if (!low)
      torso.quaternion.premultiply(
        delta.setFromEuler(
          angles.set(
            side * (0.119 * coil - 0.107 * swing),
            side * (-0.362 * coil + 0.223 * drive + 0.12 * swing),
            0.165 * coil - (broad ? 0.388 : 0.242) * drive,
            'YXZ',
          ),
        ),
      );
    head.quaternion.premultiply(
      delta.setFromEuler(
        angles.set(
          -0.149 * side * coil,
          side * (0.21 * coil - 0.22 * drive),
          howler ? 0.375 * coil - 0.347 * drive : 0.171 * drive - 0.298 * swing,
          'YXZ',
        ),
      ),
    );
    for (const s of ['L', 'R'] as const) {
      const k = s === 'L' ? -1 : 1,
        lead = k === side;
      if (low && !lead) continue;
      const arm = rig[`arm${s}`],
        fore = rig[`foreArm${s}`],
        hand = rig[`hand${s}`];
      const strength = lead || broad || howler ? 1 : 0.64;
      const weight = strength * ease(lead ? 0.238 : 0.308, 0.5, t) * ease(lead ? 0.912 : 0.813, 0.589, t);
      arm.quaternion.premultiply(delta.setFromEuler(angles.set(-0.38 * k * coil, 0, (lead ? 0.417 : -0.297) * coil, 'YXZ')));
      parent.multiplyQuaternions(hip.quaternion, torso.quaternion);
      const dip = downward ? -0.337 : low ? -0.529 : broad ? -0.285 : -0.082;
      const spread = howler ? 0.613 : broad ? 0.388 : guard ? 0.043 : 0.134;
      direct(arm, fore, dip - 0.225 * swing, k * (spread - 0.39 * swing), weight);
      direct(fore, hand, low ? -0.276 : dip + 0.092 - 0.13 * swing, -k * (0.229 + 0.471 * swing), weight);
    }
  };
}

/** Pose in body space before the existing foot and ground solves. Both arms are aimed from their
 * actual bone vectors. The supporting hand of a crawler remains on the crawl track. */
export function zombieStrike(rig: CharacterRig, t: number, strike: NonNullable<import('../../../sim/ai/types').InfectedState['strike']>) {
  const { move, side, count } = strike;
  const { hip, torso, head } = rig;
  const low = move === 'ankle' || move === 'snap';
  const cry = move === 'howl' || move === 'shriek';
  const swing = move === 'rake';
  const bite = move === 'bite' || move === 'snap';
  const overhead = move === 'cleave';
  const stumble = move === 'stumble';
  const push = move === 'shove';
  const jerk = move === 'flail' ? Math.sin(t * 21 + count) * ease(0, 0.15, t) * ease(0.94, 0.6, t) : 0;
  const coil = pulse(0, 0.29, 0.5, t);
  const drive = ease(0.3, 0.5, t) * ease(0.92, 0.55, t);
  const follow = pulse(0.5, 0.66, 0.94, t);
  const twist = side * (swing ? 0.68 : overhead ? 0.38 : push ? 0.08 : 0.21) * (coil - 0.38 * drive - follow);
  const dip = low ? 0 : (overhead ? 0.32 : 0.16) * coil - (stumble ? 0.62 : bite ? 0.47 : cry ? -0.23 : 0.18) * drive;
  torso.quaternion.premultiply(
    delta.setFromEuler(angles.set(0.32 * jerk + side * (stumble ? 0.32 * drive : 0.12 * coil), twist, dip, 'YXZ')),
  );
  head?.quaternion.premultiply(
    delta.setFromEuler(
      angles.set(
        side * (bite ? 0.32 : 0.11) * drive,
        -0.68 * twist,
        bite ? 0.38 * coil - 0.48 * drive + 0.26 * follow : cry ? 0.52 * drive - 0.26 * coil : -dip * 0.6,
        'YXZ',
      ),
    ),
  );
  for (const s of ['L', 'R'] as const) {
    const k = s === 'L' ? -1 : 1,
      lead = k === side;
    if (low && !lead) continue;
    const arm = rig[`arm${s}`],
      fore = rig[`foreArm${s}`],
      hand = rig[`hand${s}`];
    if (!arm || !fore || !hand) continue;
    const raised = (overhead && lead) || move === 'shriek';
    const wide = swing || move === 'howl';
    const weight = ease(lead ? 0 : 0.08, 0.26, t) * ease(lead ? 0.98 : 0.87, 0.62, t);
    const arc = raised ? 2.8 : push ? -1.1 : wide ? 0.2 : bite ? -1.4 : -0.63;
    const gather = raised ? 1.4 : push ? 1.3 : wide ? 1.1 : bite ? 1.25 : 0;
    const stagger = move === 'reach' && !lead ? pulse(0.18, 0.45, 0.65, t) : 0;
    const pitch = low ? -0.52 : stumble ? -0.84 : cry ? 0.6 : overhead && lead ? 0.35 : -0.08;
    const spread = wide ? 2.2 : raised ? 1.55 : push ? 0.77 : 0.6;
    const close = swing ? -side * (0.32 * drive + 1.15 * follow) : -k * 0.45 * follow;
    const tuck = bite || (!lead && (overhead || stumble));
    parent.multiplyQuaternions(hip.quaternion, torso.quaternion);
    direct(
      arm,
      fore,
      arc * coil + (tuck ? -1.6 : pitch) * drive + 2.3 * k * jerk - stagger,
      k * (spread * coil + (cry ? 1.6 : push ? 0.4 : 0.15) * drive) + close,
      weight,
      1 - gather * coil,
    );
    direct(
      fore,
      hand,
      (raised ? 2.1 : push ? 1.8 : -0.2) * coil + (tuck ? 1.1 : pitch + 0.13) * drive - (overhead ? 1.65 : 0.38) * follow + k * jerk,
      k * (wide ? 1.3 : raised ? 0.8 : -0.2) * coil - k * 0.13 * drive + close,
      weight,
      1 - (raised ? 1.3 : 0) * coil,
    );
  }
}

const Z = new Vector3(0, 0, 1);
/** Coil, strike and recover the upper body over an attack (style 1 swipe, 2 ground, 3 shield). */
export function fallbackStrike(rig: CharacterRig, attack: number, style: number): void {
  const { torso, head } = rig;
  const p = Math.max(0, Math.min(1, attack)),
    coil = 1 - Math.min(1, p * 2),
    strike = Math.sin(Math.PI * Math.max(0, Math.min(1, (p - 0.38) / 0.38))),
    recover = p > 0.76 ? 1 - (p - 0.76) / 0.24 : 0;
  const ground = style === 2,
    swipe = style === 1,
    shield = style === 3;
  const reach = Math.max(0, strike),
    guard = Math.max(0, coil * 0.85 + reach * 0.25);
  torso.quaternion.premultiply(
    delta.setFromAxisAngle(Z, (ground ? -0.08 : -0.34) * coil + (ground ? 0.12 : 0.42) * reach - 0.12 * recover),
  );
  head?.quaternion.premultiply(delta.setFromAxisAngle(Z, (ground ? -0.35 : 0.28) * coil - 0.45 * reach + 0.1 * recover));
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, -1],
    [rig.armR, rig.foreArmR, 1],
  ] as const) {
    const asymmetry = swipe ? side : shield ? (side > 0 ? 0.1 : 0.8) : ground ? 0.75 : 0.35;
    arm?.quaternion.premultiply(
      delta.setFromAxisAngle(
        Z,
        -guard * (ground ? 0.25 : 0.75) + reach * (swipe ? side * 1.1 : shield && side < 0 ? 0.2 : 0.8) + 0.15 * recover,
      ),
    );
    forearm?.quaternion.premultiply(delta.setFromAxisAngle(Z, -guard * 0.5 + reach * (swipe ? -side * 0.5 : 0.65) + asymmetry * 0.2));
  }
}
