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
      const dip = downward ? -0.337 : low ? -0.26 : broad ? -0.285 : -0.082;
      const spread = howler ? 0.613 : broad ? 0.388 : guard ? 0.043 : 0.134;
      direct(arm, fore, dip - 0.225 * swing, k * (spread - 0.39 * swing), weight);
      direct(fore, hand, low ? 0.04 : dip + 0.092 - 0.13 * swing, -k * (0.229 + 0.471 * swing), weight);
    }
  };
}

/** Crawlers leave the supporting hand on the crawl track. StandingStrike owns standing techniques.
 * `open` keeps the elbow of thick sleeves open: the bite then pushes off with the arm ahead of him instead of under his chest.
 * His palms already lie far ahead, so the striking hand is lifted off the road first and comes down on the leg,
 * and his head stays low: thrown back it would push the hood through the shoulders.
 * `rise`: how steeply the forearm comes up beside the biting head; a thick mop of hair hangs into a steep hand. */
export function zombieStrike(rig: CharacterRig, t: number, strike: NonNullable<import('../../../sim/ai/types').InfectedState['strike']>, open = false, rise = 1.1) {
  const { move, side } = strike;
  if (move !== 'ankle' && move !== 'snap') return;
  const { hip, torso, head } = rig;
  const bite = move === 'snap';
  const coil = pulse(0, 0.29, 0.5, t);
  const drive = ease(0.3, 0.5, t) * ease(0.92, 0.55, t);
  const follow = pulse(0.5, 0.66, 0.94, t);
  const twist = side * 0.21 * (coil - 0.38 * drive - follow);
  torso.quaternion.premultiply(delta.setFromEuler(angles.set(side * 0.12 * coil, twist, 0, 'YXZ')));
  head?.quaternion.premultiply(
    delta.setFromEuler(
      angles.set(side * (bite ? 0.32 : 0.11) * drive, -0.68 * twist, bite ? (open ? 0.06 : 0.38) * coil - 0.48 * drive + 0.26 * follow : 0, 'YXZ'),
    ),
  );
  const s = side === 1 ? 'R' : 'L';
  const arm = rig[`arm${s}`],
    fore = rig[`foreArm${s}`],
    hand = rig[`hand${s}`];
  if (!arm || !fore || !hand) return;
  const weight = ease(0, 0.26, t) * ease(0.98, 0.62, t);
  parent.multiplyQuaternions(hip.quaternion, torso.quaternion);
  direct(
    arm,
    fore,
    (bite ? (open ? 0.3 : -1.4) : open ? 0.6 : -0.63) * coil + (bite ? (open ? -0.55 : -1.6) : -0.52) * drive,
    side * (0.6 * coil + 0.15 * drive - 0.45 * follow),
    weight,
    1 - (bite ? (open ? 0.1 : 1.25) : 0) * coil,
  );
  direct(fore, hand, (open ? 0.35 : -0.2) * coil + (bite ? (open ? 0.05 : rise) : -0.39) * drive - 0.38 * follow, side * (-0.2 * coil - 0.13 * drive - 0.45 * follow), weight);
  // The bite pushes off with a palm on the road: the fingers bend up as the forearm goes down.
  if (bite) hand.quaternion.premultiply(delta.setFromAxisAngle(Z, 0.55 * coil * (1 - drive) * weight));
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
