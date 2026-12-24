import { infectedTraits } from '../../../data/infected';
import { corpsePose } from '../CorpseLayout';
import { Matrix4, Vector3 } from 'three';
import { isMissing, legsLeft, type BodyPart, type BodyState } from '../../../sim/body/bodyState';
import type { EntitySnapshot } from '../../../sim/world/types';
import { bracePalms, elbowHeights, raisePalms } from '../motion/kneelingArms';
import type { JointOffsets } from './JointOffsets';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import type { CrowdClip } from '../../assets/crowd';
import { capBits, capNames, ownCap } from '../../assets/crowdParts';

export function bodyPose(e: EntitySnapshot) {
  const lying = e.body?.lying;
  return lying?.supine && (lying.zone === 'head' || lying.zone?.startsWith('leg')) ? 'death-side' : corpsePose(e.id, lying?.supine);
}

const m = new Matrix4(),
  bind = new Matrix4(),
  point = new Vector3(),
  joint = new Vector3();
/** The joint that keeps the stump. */
export function cutParent(part: BodyPart) {
  const side = part.slice(-1);
  if (part.startsWith('foreArm')) return 'arm' + side;
  if (part.startsWith('hand')) return 'foreArm' + side;
  if (part.startsWith('shin')) return 'leg' + side;
  if (part.startsWith('arm')) return side === 'L' ? 'armR' : 'armL';
  return 'torso';
}
export function removedJoints(roots: readonly BodyPart[]) {
  const names: string[] = [];
  for (const root of roots) {
    const side = root.slice(-1);
    names.push(root);
    // Animals carry their skin on extra joints of the same limb: legF/pawF, legB/pawB and the jaw.
    if (root.startsWith('arm')) names.push('legF' + side, 'foreArm' + side, 'hand' + side);
    if (root.startsWith('foreArm')) names.push('hand' + side);
    if (/^(arm|foreArm|hand)/.test(root)) names.push('pawF' + side);
    if (root.startsWith('leg')) names.push('legB' + side, 'shin' + side);
    if (/^(leg|shin)/.test(root)) names.push('foot' + side, 'toes' + side, 'pawB' + side);
    if (root === 'head') names.push('jaw');
  }
  return names;
}

const capped: readonly BodyPart[] = ['armL', 'armR', 'legL', 'legR'];
/** Cut bits of what ends in a stump cap (`stumpCaps`): whole arms and legs, or with 'joints' every cut. */
export function stumpMask(body: BodyState | undefined, clip: CrowdClip): number {
  if ((!clip.stumpCaps && clip.rawEnds === undefined) || !body?.missing.length) return 0;
  // A hand lost with its arm shows only the arm's own raw end.
  const roots = body.missing.filter(part => !body.missing.some(other => other !== part && removedJoints([other]).includes(part)));
  // A forearm joint in the palm goes with the hand, so the raw disc in the sleeve is the forearm's.
  if (clip.palmForeArm && clip.stumpCaps === 'painted') for (const [i, part] of roots.entries()) if (part.startsWith('hand')) roots[i] = `foreArm${part.slice(-1)}` as BodyPart;
  const cut = (shown: (i: number) => boolean) => capNames.reduce((mask, part, i) => mask | (roots.includes(part as BodyPart) && shown(i) ? capBits[i] : 0), 0);
  const own = clip.rawEnds !== undefined || clip.stumpCaps === 'folded' ? cut(i => i >= ownCap) : 0;
  if (!clip.stumpCaps) return own;
  if (clip.stumpCaps === 'joints') return own | cut(i => i < ownCap);
  // The head has one code only.
  if (clip.stumpCaps === 'folded') return own | cut(i => i === 0);
  return own | capped.reduce((mask, part, bit) => mask | (body.missing.includes(part) ? 1 << bit : 0), 0);
}

/** `overlay.z` of a turned resident: 2, the stump bits, and a quarter more when some cut has no raw end of its own.
 * Then what folds away at the cut is painted as flesh (CivilianMaterial). */
export function residentStumps(body: BodyState | undefined, clip: CrowdClip): number {
  const mask = stumpMask(body, clip),
    ends = clip.rawEnds ?? 0;
  const bare = body?.missing.some(
    part =>
      !body.missing.some(other => other !== part && removedJoints([other]).includes(part)) &&
      // A loose skirt hangs on by the lost thigh and stays cloth.
      !(clip.looseCloth !== undefined && part.startsWith('leg')) &&
      !capNames.some((name, i) => name === part && ends & capBits[i]),
  );
  return 2 + mask + (bare ? 0.25 : 0);
}

// A crawl authored for intact knees and feet can float after a cut. Ground the
// nearest remaining sole, palm, elbow, knee or hip before collapsing the removed joints.
function groundCrawl(row: Float32Array, { parts, binds }: CrowdClip, body: BodyState) {
  let gap = Infinity;
  for (const side of ['L', 'R'] as const) {
    for (const limb of ['arm', 'foreArm', 'hand', 'leg', 'shin'] as const) {
      const part = `${limb}${side}` as const;
      const i = parts.indexOf(part);
      if (i < 0 || (limb === 'hand' && isMissing(body, part))) continue;
      if (limb === 'shin' && isMissing(body, `leg${side}`)) continue;
      if (limb === 'foreArm' && isMissing(body, `arm${side}`)) continue;
      const thickness = limb === 'leg' ? 0.13 : limb === 'hand' ? 0.055 : 0.075;
      gap = Math.min(gap, row[i * 16 + 13] - thickness);
    }
  }
  for (const side of ['L', 'R'] as const) {
    const i = parts.indexOf(`foot${side}`);
    if (i < 0 || !binds || isMissing(body, `leg${side}`) || isMissing(body, `shin${side}`)) continue;
    // The floor point below the resting ankle, carried by the posed foot.
    bind.fromArray(binds, i * 16);
    point.setFromMatrixPosition(m.copy(bind).invert()).setY(0);
    gap = Math.min(gap, point.applyMatrix4(bind).applyMatrix4(m.fromArray(row, i * 16)).y);
  }
  if (Number.isFinite(gap) && gap > 0) {
    for (let i = 13; i < row.length; i += 16) row[i] -= gap;
  }
}

/** Fold every severed influence into the cut pivot. Skin weights at the seam still meet
 * the adjacent joint. Keep matrices invertible for palette transitions and picking. */
/** At rest the only leg left carries the body: a settling step meant for two feet would leave it hanging in the air. */
function standOnLastLeg(e: EntitySnapshot, body: BodyState, row: Float32Array, { parts, binds }: CrowdPosePalette['clip']) {
  if (!binds || legsLeft(e) !== 1 || e.infected?.state !== 'idle' || e.infected.legLost || e.motion?.moving || e.combat?.reaction) return;
  const foot = parts.indexOf(isMissing(body, 'shinL') ? 'footR' : 'footL');
  if (foot < 0) return;
  const rest = bind.fromArray(binds, foot * 16).invert().elements[13];
  const rise = row[foot * 16 + 13] - rest;
  // More than a step is a jump or a fall.
  if (rise <= 0 || rise > 0.15) return;
  for (let i = 13; i < parts.length * 16; i += 16) row[i] -= rise;
}

export function foldCuts(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number]) {
  const body = e.body;
  if (!body?.missing.length) return frame;
  const { parts } = poses.clip;
  const result = poses.correct(e.id, frame, ...blend, row => {
    if (!poses.clip.fistCrawl && !poses.clip.groundedCrawl && e.infected?.legLost && e.infected.state !== 'dead') {
      if (poses.clip.kneeCrawl?.straight) raisePalms(row, poses.clip, elbowHeights(row, poses.clip));
      else if (poses.clip.kneeCrawl || poses.clip.hands) bracePalms(row, poses.clip);
      else groundCrawl(row, poses.clip, body);
    }
    standOnLastLeg(e, body, row, poses.clip);
    for (const root of body.missing) {
      // The triangle mask owns this cut. Folding the joint would also shrink the jacket.
      if (poses.clip.stumpCaps === 'joints' || (root === 'head' && poses.clip.neckCut)) continue;
      const i = parts.indexOf(root);
      if (i < 0) continue;
      point.setFromMatrixPosition(m.fromArray(row, i * 16));
      const { wristCut, shoulderCut, shoulderWound, hipCut, headCut, cutInset, shinDrop, binds } = poses.clip;
      const [end, above] = root.startsWith('arm')
        ? [shoulderCut, 'torso']
        : root === 'head'
        ? [headCut, 'torso']
        : /^(foreArm|hand)/.test(root)
          ? [wristCut, 'arm' + root.slice(-1)]
          : root.startsWith('leg')
            ? [hipCut, 'hip']
            : [];
      if (end && binds) {
        const part = parts.indexOf(above!);
        point.set(end[0], end[1], root.endsWith('L') ? -end[2] : end[2]);
        point.applyMatrix4(bind.fromArray(binds, part * 16)).applyMatrix4(m.fromArray(row, part * 16));
      }
      // A loose skirt keeps hanging where the thigh was: folded up to the hip, the leg would pull the cloth open.
      if (poses.clip.looseCloth !== undefined && root.startsWith('leg')) {
        joint.setFromMatrixPosition(m.fromArray(row, parts.indexOf('shin' + root.slice(-1)) * 16));
        point.setFromMatrixPosition(m.fromArray(row, i * 16)).lerp(joint, 0.75);
      }
      // A given wrist already lies behind its raw end.
      const inset = typeof cutInset === 'object' ? cutInset[root.startsWith('foreArm') ? 1 : 0] : cutInset;
      const inner = inset && (wristCut ? /^shin/ : /^(foreArm|hand|shin)/).test(root) ? parts.indexOf(cutParent(root)) : -1;
      if (inner >= 0) {
        // Up the surviving bone, so the sleeve closes behind the raw end.
        joint.setFromMatrixPosition(m.fromArray(row, inner * 16)).sub(point);
        point.addScaledVector(joint, Math.min(0.5, inset! / Math.max(joint.length(), 1e-3)));
      }
      m.makeScale(0.001, 0.001, 0.001).setPosition(point);
      // Where the forearm joint sits in the palm, a lost hand takes that joint along.
      const cut = poses.clip.palmForeArm && root.startsWith('hand') ? (`foreArm${root.slice(-1)}` as BodyPart) : root;
      for (const part of removedJoints([cut])) {
        const j = parts.indexOf(part);
        if (j >= 0) m.toArray(row, j * 16);
      }
      if (shoulderWound && binds && root.startsWith('arm')) {
        const torso = parts.indexOf('torso');
        point.set(shoulderWound[0], shoulderWound[1], root.endsWith('L') ? -shoulderWound[2] : shoulderWound[2]);
        point.applyMatrix4(bind.fromArray(binds, torso * 16)).applyMatrix4(m.fromArray(row, torso * 16));
        m.makeScale(0.001, 0.001, 0.001).setPosition(point).toArray(row, parts.indexOf(`foreArm${root.slice(-1)}`) * 16);
      }
      const foot = shinDrop && inner >= 0 && root.startsWith('shin') ? parts.indexOf(`foot${root.slice(-1)}` as BodyPart) : -1;
      // Down the thigh's own line: what hangs on the foot by a small share comes out below the cloth.
      if (foot >= 0) m.makeScale(1e-6, 1e-6, 1e-6).setPosition(point.addScaledVector(joint.normalize(), -shinDrop!)).toArray(row, foot * 16);
    }
  });
  blend[1] = 1;
  return result;
}

export function injuredPose(e: EntitySnapshot, body: BodyState, tick: number, out: JointOffsets) {
  if (e.infected?.state === 'dead' || e.corpse || e.infectionRise) return;
  const phase = (e.motion?.distance ?? 0) * 6.4;
  const side = isMissing(body, 'shinL') ? -1 : 1;
  const count = legsLeft(e);
  // Only a standing body hops on one leg. The hop would tip a crawling one into the road.
  if (count === 1 && !e.infected?.legLost && !infectedTraits(e.archetype)?.view?.crawls) {
    const dip = 0.5 + 0.5 * Math.sin(phase * side);
    out.add('torso', side * (0.12 + 0.22 * dip), 0.13 * dip, -0.13 * dip);
    out.add(side === 1 ? 'legR' : 'legL', 0.13 * side, 0, 0.36 * dip);
    if (!e.motion?.moving) {
      // Standing on one leg he keeps catching his balance: the trunk tips, the arms row against it.
      const tip = Math.sin(tick * 0.075) + 0.45 * Math.sin(tick * 0.19 + 1);
      out.add('torso', 0.055 * tip, 0.04 * tip, 0);
      out.add('armL', -0.26 * tip - 0.12, 0, 0.12 * tip);
      out.add('armR', -0.26 * tip + 0.12, 0, -0.12 * tip);
      out.add('head', -0.05 * tip, 0, 0);
    }
  }
  // Ordinary wounds leave a visible favouring of the injured limb. The
  // strike solver and rising contacts own the limbs while those actions run.
  if (!e.combat?.reaction?.heavy || tick >= e.combat.reaction.until) {
    for (const sign of [-1, 1]) {
      const suffix = sign < 0 ? 'L' : 'R';
      if (!isMissing(body, `hand${suffix}`) && body.wounds.some(w => w.zone === `arm${suffix}`)) {
        out.add(`arm${suffix}`, sign * 0.15, 0, -0.6);
        out.add(`foreArm${suffix}`, 0, 0, -0.31);
      }
      if (count === 2 && e.motion?.moving && body.wounds.some(w => w.zone === `leg${suffix}`)) {
        const dip = 0.5 + 0.5 * Math.sin(phase * sign);
        out.add('torso', sign * 0.21 * dip, 0, -0.13 * dip);
        out.add(`leg${suffix}`, 0, 0, 0.12 * dip);
        out.add(`shin${suffix}`, 0, 0, -0.24 * dip);
      }
    }
  }
  const left = isMissing(body, 'handL'),
    right = isMissing(body, 'handR');
  if (left !== right) {
    const reach = e.infected?.state === 'attack' ? 0.65 : count ? 0.26 : 0.41;
    out.add(left ? 'armR' : 'armL', left ? -0.18 : 0.18, 0, reach * (0.6 + 0.4 * Math.cos(phase + tick * 0.04)));
    out.add('torso', left ? -0.1 : 0.1, left ? 0.16 : -0.16, 0);
  }
}
