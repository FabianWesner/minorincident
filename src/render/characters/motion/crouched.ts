import { Euler, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { ease } from './pose';
import { crawl, puppet, type Rig } from './slightAlpha';

/**
 * Pose pass for the common worker. The shared clips stand him on straight, spread legs, crawl on both boots and hide
 * his face behind the arms while he bites. `wide` plants the feet apart instead, for a hunched body with its own crawl.
 * Rows keep their timing and their foot placement. Runs once per loaded bake.
 */
const gaits = /^(walk|shamble|infected-(frail|lurch))$/;
const stances = /^(idle|infected-idle|infected-search|windup|hurt|stagger-left|stagger-right)$/;
const armChain = ['armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR'];
const target = new Vector3(),
  pole = new Vector3(),
  turn = new Quaternion(),
  angles = new Euler(0, 0, 0, 'YXZ');

export function poseCrouched(clip: CrowdClip, matrices: Float32Array, wide = false): void {
  const rig = puppet(clip, matrices);
  if (!wide) clip.groundedCrawl = true;
  const rest = new Map<string, Quaternion>();
  if (wide) {
    rig.load(alphaCrowdClips.indexOf('infection-stagger') * framesPerClip);
    for (const name of armChain) rest.set(name, rig.nodes.get(name)!.quaternion.clone());
  }
  for (const [clipIndex, name] of alphaCrowdClips.entries()) {
    const first = clipIndex * framesPerClip;
    if (first + framesPerClip > clip.frames) break;
    const depth = stances.test(name) ? 0.075 : gaits.test(name) ? 0.05 : name === 'swing' ? 0.075 : 0;
    const turning = wide && /^infection-(stagger|collapse)$/.test(name);
    if (!depth && !turning && (wide || name !== 'crawl')) continue;
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1);
      if (name === 'crawl') crawl(rig, t, 0.235, 0.288);
      else if (turning) {
        rig.load(first + f);
        calm(rig, rest, name === 'infection-stagger' ? 1 : ease(0.6, 0.3, t));
      } else {
        rig.load(first + f);
        if (wide) sink(rig, depth * 1.3, gaits.test(name) ? -0.03 : -0.12, name === 'windup' ? 0.42 * ease(0, 0.8, t) : 0);
        else sink(rig, depth, stances.test(name) || name === 'swing' ? 0.05 : 0.03, name === 'swing' ? 0 : stances.test(name) ? 0.14 : 0.08);
        if (/idle|search/.test(name)) bare(rig, wide);
        if (name === 'swing') grab(rig, ease(0.02, 0.24, t) * ease(1, 0.8, t));
        // A thrown-up claw hides the whole head from the street camera.
        if (/^(infected-(lurch|frail)|walk|shamble)$/.test(name)) grab(rig, 1);
      }
      rig.store(first + f);
    }
  }
}

/** The bent knees alone, for an outfit whose borrowed rig keeps its own arms and crawl (`bentKnees`). Standing only: a stride
 * bends them already, and solving its lifted leg again turned that leg over for one sample. */
export function poseBentKnees(clip: CrowdClip): void {
  const rig = puppet(clip, clip.matrices as Float32Array);
  for (const [clipIndex, name] of alphaCrowdClips.entries()) {
    const first = clipIndex * framesPerClip;
    if (!stances.test(name) || first + framesPerClip > clip.frames) continue;
    for (let f = first; f < first + framesPerClip; f++) {
      rig.load(f);
      sink(rig, 0.05, 0, 0.05);
      if (name === 'hurt') {
        // Hit, the jaw stays above what is tied at the chest.
        const up = Math.sin((Math.PI * (f - first)) / (framesPerClip - 1)) ** 0.6,
          head = rig.nodes.get('head')!;
        head.quaternion.premultiply(turn.setFromEuler(angles.set(0, 0, 0.5 * up)));
        head.position.x += 0.03 * up;
        head.position.y += 0.05 * up;
      }
      rig.store(f);
    }
  }
}

/** Lower the pelvis over the planted boots, a little closer together. The chest opens so that the big head clears the collar. */
function sink(rig: Rig, depth: number, inward: number, open: number) {
  const hip = rig.nodes.get('hip')!,
    torso = rig.nodes.get('torso')!,
    head = rig.nodes.get('head')!;
  const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
  hip.position.y -= depth;
  hip.position.x -= depth * 0.35;
  torso.quaternion.premultiply(turn.setFromEuler(angles.set(0, 0, open)));
  head.quaternion.premultiply(turn.setFromEuler(angles.set(0, 0, -open * 0.4)));
  hip.updateMatrixWorld(true);
  for (const [i, leg] of rig.legs.entries()) {
    const k = i === 0 ? -1 : 1,
      { at, facing } = feet[i];
    at.z -= k * inward;
    pole.set(1, 0.1, k * 0.32);
    leg.solve(at, pole, facing, 1, true);
  }
}

/** The right claw hangs lower and wider, so that the tie and the open mouth show between the hands. */
function bare(rig: Rig, wide: boolean) {
  rig.arms[1].solve(rig.at('handR').add(target.set(-0.04, -0.13, 0.12)), pole.set(-0.3, -1, 0.7), rig.facing('handR'), 1, true);
  if (wide) rig.arms[0].solve(rig.at('handL').add(target.set(0.03, 0.04, -0.09)), pole.set(-0.3, -1, -0.7), rig.facing('handL'), 1, true);
}

/** The shared throw rolls the left forearm half around, and a wide sleeve with it: the arms go up from the shoulder alone. */
function calm(rig: Rig, rest: Map<string, Quaternion>, w: number) {
  for (const [name, still] of rest) rig.nodes.get(name)!.quaternion.slerp(still, w * (name.startsWith('arm') ? 0.6 : 1));
}

/** Both claws hold on at chest height, wide of the chin, so the jaw stays in sight. */
function grab(rig: Rig, w: number) {
  if (!w) return;
  const chest = rig.at('torso'),
    chin = rig.at('head').y;
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      name = 'hand' + 'LR'[i],
      from = rig.at(name);
    target.set(Math.max(from.x, chest.x + 0.42), Math.min(from.y, chin - (w === 1 ? 0.3 : 0.16)), chest.z + k * Math.max(0.3, Math.abs(from.z - chest.z)));
    target.lerpVectors(from, target, w);
    pole.set(-0.3, -1, k * 0.7);
    arm.solve(target, pole, rig.facing(name), w, true);
  }
}
