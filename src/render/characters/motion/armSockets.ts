import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import type { AssetViewTraits } from '../../../assets/viewTraits';
import { limitAnkles, seatLegs } from './legSockets';

/** Where the drawn right arm hinges in the rest pose (m), and how far (rad) its wrist may fold. */
export interface ArmSockets {
  readonly shoulder: readonly [number, number, number];
  readonly wrist: readonly [number, number, number];
  readonly fold: number;
  /** Where the fingers hinge, for a hand drawn away from the rig's own finger joint. */
  readonly knuckles?: readonly [number, number, number];
}

/** Move the joints of a borrowed skeleton into the drawn arms and legs, for the outfits that ask for it. */
export function seatLimbs<T extends CrowdClip>(clip: T, traits: AssetViewTraits | undefined): T {
  const armed = traits?.armSockets ? seatArms(clip, traits.armSockets) : clip;
  if (!traits?.legSockets) return armed;
  const foot = (side: string) => 16 * clip.parts.indexOf('foot' + side);
  const soleRest = clip.soleRest ?? ['L', 'R'].map(side => Array.from(clip.binds!.slice(foot(side), foot(side) + 16)));
  return { ...seatLegs(armed, traits.legSockets), seatedLegs: true, soleRest };
}

/** Hang both arms from the joints of the drawn body (`armSockets`). The donor's arm turns about a point above her shoulder and
 * its forearm about one beside her wrist, so a raised arm slid out of the shoulder and a bent hand off the arm. Runs before
 * every other pose layer: contacts, strikes and cuts then work on the moved joints. */
export function seatArms<T extends CrowdClip>(clip: T, { shoulder, wrist, fold, knuckles }: ArmSockets): T {
  if (!clip.binds) return clip;
  const stride = clip.parts.length * 16,
    matrices = Float32Array.from(clip.matrices),
    binds = Float32Array.from(clip.binds);
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part * 16);
  const at = new Vector3(),
    away = new Vector3(),
    straight = new Quaternion(),
    turned = new Quaternion(),
    limited = new Matrix4();
  const torsoBind = bind(clip.parts.indexOf('torso')),
    torso = new Matrix4();
  for (const side of ['L', 'R']) {
    const parts = ['arm', 'foreArm', 'hand', 'weaponSocket'].map(name => clip.parts.indexOf(name + side)).filter(i => i >= 0);
    const mirror = (p: readonly number[]) => new Vector3(p[0], p[1], side === 'L' ? -p[2] : p[2]);
    const joints = [shoulder, wrist, ...(knuckles ? [knuckles] : [])].map(mirror);
    const old = parts.map(bind);
    // Rest places of the moved joints: the skin itself does not move at rest.
    const rest = old.map((m, i) => (joints[i] ? m.clone().invert().setPosition(joints[i]) : m.clone().invert()));
    for (const [i, part] of parts.entries()) rest[i].clone().invert().toArray(binds, part * 16);
    const skins = parts.map(() => new Matrix4());
    /** Bring the joint back to where its parent holds it, with everything that hangs on it. */
    const seat = (from: number, parent: Matrix4) => {
      away.copy(joints[from]).applyMatrix4(parent).sub(at.copy(joints[from]).applyMatrix4(skins[from]));
      for (const m of skins.slice(from)) m.setPosition(at.setFromMatrixPosition(m).add(away));
    };
    for (let base = 0; base < matrices.length; base += stride) {
      torso.fromArray(matrices, base + clip.parts.indexOf('torso') * 16).multiply(torsoBind);
      for (const [i, part] of parts.entries()) skins[i].fromArray(matrices, base + part * 16).multiply(old[i]);
      seat(0, torso);
      straight.setFromRotationMatrix(limited.extractRotation(skins[0]));
      turned.setFromRotationMatrix(limited.extractRotation(skins[1]));
      const angle = straight.angleTo(turned);
      if (angle > fold) {
        straight.slerp(turned, fold / angle).multiply(turned.invert());
        limited.makeRotationFromQuaternion(straight);
        for (const m of skins.slice(1)) m.premultiply(limited);
      }
      seat(1, skins[0]);
      if (knuckles) seat(2, skins[1]);
      for (const [i, part] of parts.entries()) skins[i].multiply(rest[i]).toArray(matrices, base + part * 16);
    }
  }
  return { ...clip, matrices, binds };
}

/** Keep the shoes of a falling body on her legs. The donor's knee sits down in the shoe and flips there, which tore the
 * shoe off the shin: past `loose` metres the ankle follows the leg, and past `fold` radians so does the shoe's turn. */
export function holdAnkles(clip: CrowdClip, frame: number, loose = 0.02, fold = 0.9): void {
  const { parts, matrices, binds } = clip;
  if (!binds) return;
  if (clip.seatedLegs) return limitAnkles(clip, frame);
  const rows = matrices as Float32Array,
    base = frame * parts.length * 16,
    skin = (part: number) => new Matrix4().fromArray(rows, base + part * 16).multiply(new Matrix4().fromArray(binds, part * 16));
  for (const side of ['L', 'R']) {
    const [leg, shin, foot] = ['leg', 'shin', 'foot'].map(name => parts.indexOf(name + side));
    if (leg < 0 || shin < 0 || foot < 0) continue;
    const ankle = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds, shin * 16).invert()),
      upper = skin(leg),
      lower = skin(foot),
      held = ankle.clone().applyMatrix4(upper),
      at = ankle.applyMatrix4(lower),
      a = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(upper)),
      b = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(lower)),
      angle = a.angleTo(b),
      gap = held.distanceTo(at),
      turn = new Matrix4();
    if (angle > fold) turn.makeRotationFromQuaternion(a.slerp(b, fold / angle).multiply(b.invert()));
    if (angle <= fold && gap <= loose) continue;
    held.lerp(at, Math.min(1, loose / Math.max(gap, 1e-6)));
    turn.setPosition(held.sub(at.applyMatrix4(turn)));
    for (const part of [shin, foot]) new Matrix4().fromArray(rows, base + part * 16).premultiply(turn).toArray(rows, base + part * 16);
  }
}
