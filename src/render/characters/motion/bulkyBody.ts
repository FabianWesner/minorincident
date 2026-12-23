import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { lowestVertex } from '../fallGround';
import { tau } from './pose';
import { poseSitUp, puppet, solve, steadyArmRoll, step } from './slightAlpha';

const Z = new Vector3(0, 0, 1),
  target = new Vector3(),
  pole = new Vector3(),
  turn = new Quaternion();
/** Pitch of the pelvis and the arch of the back (rad), and how far (m) the planted palms travel. */
const lean = -1.2,
  arch = 0.34,
  travel = 0.11;
/** Seat of such a body against the shared one, and how wide it stands against its rest pose. */
const seat = 1.9,
  stance = 0.79;

/** Rows of a figure with a big belly on short legs (`kneeCrawl: 'dragged'`). */
export function poseBulkyBody(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, clearance = 0.01): void {
  poseDraggedCrawl(clip, matrices, geometry, clearance);
  steadyArmRoll(clip, matrices);
  poseSitUp(clip, matrices, 'get-up', seat);
  poseSitUp(clip, matrices, 'infection-rise', seat);
  standSquare(clip, matrices);
}

/** The shared stances straddle wide with one boot off the road. He stands on both from the first sample. */
function standSquare(clip: CrowdClip, matrices: Float32Array): void {
  const rig = puppet(clip, matrices);
  rig.rest();
  rig.nodes.get('hip')!.updateMatrixWorld(true);
  const soles = ['L', 'R'].map(s => ({ at: rig.at('foot' + s), facing: rig.facing('foot' + s) }));
  for (const name of ['idle', 'infected-idle', 'infected-search'] as const) {
    const first = alphaCrowdClips.indexOf(name) * framesPerClip;
    if (first < 0 || first + framesPerClip > clip.frames) continue;
    for (let f = 0; f < framesPerClip; f++) {
      rig.load(first + f);
      for (const [i, leg] of rig.legs.entries()) {
        target.copy(soles[i].at);
        target.z *= stance;
        pole.set(1, 0.3, i ? 0.35 : -0.35);
        leg.solve(target, pole, soles[i].facing, 1, true);
      }
      rig.store(first + f);
    }
  }
}

/** The crawl of a belly too big to kneel over (`kneeCrawl: 'dragged'`): he hauls himself along on both arms, the belly just
 * off the road, and the legs trail out behind the hem and push in turn. In rest units, like the rows themselves. */
function poseDraggedCrawl(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, clearance: number): void {
  const first = alphaCrowdClips.indexOf('crawl') * framesPerClip;
  if (first < 0 || first + framesPerClip > clip.frames) return;
  const rig = puppet(clip, matrices),
    hip = rig.nodes.get('hip')!,
    torso = rig.nodes.get('torso')!,
    head = rig.nodes.get('head')!;
  let frame = first,
    palm = Infinity;
  const lowest = (...names: string[]) => {
    const low = lowestVertex({ ...clip, matrices }, geometry, new Set(names.map(name => clip.parts.indexOf(name))));
    return () => {
      rig.store(frame);
      return low(frame);
    };
  };
  const trunk = lowest('hip', 'torso', 'legL', 'legR'),
    palms = ['L', 'R'].map(s => lowest('hand' + s)),
    legs = ['L', 'R'].map(s => lowest('shin' + s, 'foot' + s));
  for (let f = 0; f < framesPerClip; f++) {
    const t = f / (framesPerClip - 1),
      beat = t * tau;
    frame = first + f;
    rig.rest();
    hip.position.set(0, 1, 0.02 * Math.sin(beat));
    hip.rotation.set(0.07 * Math.sin(beat), 0.09 * Math.cos(beat), lean, 'YXZ');
    torso.rotation.set(-0.09 * Math.sin(beat), -0.15 * Math.cos(beat), arch + 0.03 * Math.cos(beat * 2), 'YXZ');
    head.rotation.set(0.12 + 0.05 * Math.sin(beat), 0.12 * Math.sin(beat - 0.6), 0.52 + 0.05 * Math.cos(beat * 2), 'YXZ');
    for (const [i, leg] of rig.legs.entries()) {
      const { reach } = step((t + 0.5 + 0.5 * i) % 1);
      // The thigh draws up a little under the hem and the knee turns out with it.
      leg.upper.quaternion.setFromAxisAngle(Z, -lean - 1.42 + 0.14 * reach);
    }
    hip.updateMatrixWorld(true);
    hip.position.y -= trunk() - clearance;
    hip.updateMatrixWorld(true);
    for (const [i, leg] of rig.legs.entries()) {
      const { lift } = step((t + 0.5 + 0.5 * i) % 1);
      const bend = (knee: number) => {
        leg.middle.quaternion.setFromAxisAngle(Z, knee);
        // The boot trails on its toe.
        leg.end.quaternion.setFromAxisAngle(Z, -0.55 - knee * 0.5);
        leg.upper.updateWorldMatrix(false, true);
      };
      // Bent back at the knee (negative) the shin rises: straighten it until the boot meets the road.
      solve(0.35, -1.1, 0.03 * lift, knee => {
        bend(knee);
        return legs[i]();
      });
    }
    for (const [i, arm] of rig.arms.entries()) {
      const k = i === 0 ? -1 : 1,
        { reach, lift } = step((t + 0.5 * i) % 1),
        shoulder = rig.at('arm' + 'LR'[i]);
      solve(-0.1, 0.7, 0.07 * lift, height => {
        target.set(shoulder.x + 0.16 + travel * reach, height, shoulder.z + k * (0.12 + 0.03 * lift));
        pole.set(-0.7, 0.35, k);
        arm.solve(target, pole, turn.setFromAxisAngle(Z, -0.25 - 0.4 * lift), 1, true);
        return palms[i]();
      });
    }
    palm = Math.min(palm, rig.at('handL').y, rig.at('handR').y);
    rig.store(frame);
  }
  clip.kneeCrawl = { palm, bulky: true };
}
