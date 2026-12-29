import { balanceGaze } from './gaze';
import { Euler, type Group, Matrix4, Quaternion, Vector3 } from 'three';
import { civilianClips, framesPerClip } from '../crowdClipNames';
import type { PreparedCivilian } from '../../npc/prepareCivilianGeometry';
import { facePalette, residentExpression, moveFeature } from '../residentFace';
import { fieldBearing, personalize } from './bearing';
import { turned } from './infected';
import { poseTurnout } from './turnoutPoses';
import { assetView } from '../../../assets/viewTraits';
import { rescue } from './rescue';
import { clothLayer, looseClothJoint, skirtDrape } from './apron';
import { skirtPoints } from './skirtCloth';
import { bearOnCloth } from '../fallGround';
import { restOnRoad } from './roadRest';
import { drawnShoulders } from './drawnShoulders';
import { settleLimbs } from './fallSettle';
import { shiftWeight } from './weightShift';
import { poseSupportedRise } from './supportedRise';
import { unwindElbows } from './softWrists';
import { routines, seatedAt } from './routines';
import { seatSpecs, sitHipHeight } from '../../../sim/district/seats';
import { canonicalScale } from '../../../content/districts/canonicalScale';
import { residents } from './residents';
import { guard, poseGuard, standBack } from './guard';
import { soldier } from './soldier';
import { officer } from './officer';
import { medic } from './medic';
import { hangArms, relaxed } from './hangingArms';
import { labTech, poseLabTech } from './labTech';
import { poseClerk, poseCrawl, poseDepotClerk, poseGardener, poseInfectedRise, poseMedic, poseMia, poseRosa, poseSkirt, poseTrouserCrawl } from './medicPoses';
import { poseBushyHair } from './backRest';
import { restHandsOnLap } from './seatedHands';
import { crawlHulls, palmHulls } from '../handHull';
import { lowerPalms } from './lowerPalms';
import type { SkinnedCrowdClip } from '../bakeInfected';
import { ease, pulse, tau, type Movement, type Pose } from './pose';

type Clip = PreparedCivilian['clip'];
/**
 * Seated rows for actual seat heights (coordinator 12-17 after the canonical seat sizes: "hip on the seat, feet on the ground").
 * `lift` is the sitter's root lift above its ground (seats.ts `seatAnchor().lift`): every authored seat at its canonical size,
 * plus a 4 cm grid for staged seats (kerbs, crates). Each row is the `npc-sit` hold with the thigh angle solved per body, so the
 * lowest foot vertex lands where it stands in `idle`.
 */
const seatLifts = [
  ...new Set(Object.entries(seatSpecs).map(([id, spec]) => +(spec.top * canonicalScale(id) + 0.12 - sitHipHeight).toFixed(4))),
];
export const sitRowLifts: readonly number[] = [
  ...seatLifts,
  ...[-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12].filter(l => seatLifts.every(s => Math.abs(s - l) > 0.015)),
];
const sitRowNames = sitRowLifts.map((_, i) => `npc-sit@${i}`);
/** Index of the seated row nearest to a root lift (metres above the sitter's ground). */
export function nearestSitRow(lift: number): number {
  let best = 0;
  for (let i = 1; i < sitRowLifts.length; i++) if (Math.abs(sitRowLifts[i] - lift) < Math.abs(sitRowLifts[best] - lift)) best = i;
  return best;
}
export const civilianPoseNames = [...civilianClips, 'ally-swing', 'parcel-walk', ...sitRowNames] as const;
export const bracedStance = (clip: string | undefined) => clip === 'ff-pry' || clip === 'npc-stand-back';
const motions: Record<string, Movement> = { ...residents, ...routines, ...rescue, ...turned };
const campaignAtlases = new WeakMap<Clip, Clip>();

// Poses lowered to the road must fit each outfit, even for the rigid,
// precomputed corpse meshes. Work in bind space exactly as the shader does.
function floorSamples(baked: PreparedCivilian, parts: string[], binds: Float32Array, cloth?: number) {
  const pos = baked.geometry.getAttribute('position'),
    part = baked.geometry.getAttribute('_parts');
  const points = parts.map(() => [] as number[]);
  const inv = parts.map((_, i) => new Matrix4().fromArray(binds, 16 * i));
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const j = part.getX(i);
    if (j === cloth) continue;
    v.fromBufferAttribute(pos, i).applyMatrix4(inv[j]);
    points[j].push(v.x, v.y, v.z);
  }
  return points;
}
/** `onlyUp` keeps a standing clip as posed unless some of it has sunk through the floor. */
function settle(world: Matrix4[], points: number[][], clearance = 0.006, onlyUp = false) {
  let min = Infinity;
  for (let i = 0; i < world.length; i++) {
    const m = world[i].elements,
      p = points[i];
    for (let j = 0; j < p.length; j += 3) min = Math.min(min, p[j] * m[1] + p[j + 1] * m[5] + p[j + 2] * m[9] + m[13]);
  }
  const rise = clearance - min;
  for (const m of world) m.elements[13] += onlyUp ? Math.max(0, rise) : rise;
}

/** Dale's fist passes beside the peak of his cap, not through it. */
function bangClear(t: number): Pose {
  const p = rescue['npc-bang'](t);
  personalize(p, 'npc.dale.aftermath', 'npc-bang', t);
  fieldBearing(p, 'npc.dale.aftermath', 'npc-bang', t);
  const [x, y, z] = p.armR;
  p.armR = [x + 0.26, y - 0.46, z - 0.14];
  return p;
}
/** Dale walks with loose arms that swing from the shoulder, elbows easy, and rolls a little over the standing boot. */
function amble(name: string, strength: number): Movement {
  return t => {
    const p = residents[name](t);
    personalize(p, 'npc.dale.aftermath', name, t);
    const beat = t * tau;
    p.torso[0] += 0.045 * Math.sin(beat - 0.15);
    p.torso[1] += 0.09 * strength * Math.cos(beat - 0.45);
    p.hip[0] -= 0.03 * Math.sin(beat - 0.15);
    for (const [s, k] of [
      ['L', -1],
      ['R', 1],
    ] as const) {
      const swing = k * Math.cos(beat - 0.42),
        lag = k * Math.cos(beat - 0.95);
      p['arm' + s] = [0.11 * k, -0.05 * k, -0.1 + 0.44 * strength * swing];
      p['foreArm' + s] = [0.05 * k, 0.12 * k, 0.36 + 0.24 * strength * lag];
      p['hand' + s] = [0.05 * k, 0.05 * k, -0.06 + 0.14 * strength * k * Math.cos(beat - 1.4)];
    }
    return p;
  };
}
/** Held, she throws her left arm up beside her big hair, not through it. */
function wrench(t: number): Pose {
  const p = motions['civ-grabbed'](t),
    flail = pulse(0.039, 0.297, 0.673, t);
  fieldBearing(p, 'npc.mrs-alvarez', 'civ-grabbed', t);
  p.armL[0] -= 1.15 * flail;
  p.armL[2] -= 0.35 * flail;
  return p;
}
/** Grabbed: the arm he throws up goes past the side of his face, not across his eyes. */
function strugglePastFace(t: number): Pose {
  const p = residents['civ-grabbed'](t),
    raised = pulse(0.039, 0.297, 0.673, t);
  p.armL[0] -= 1.05 * raised;
  p.armL[1] += 0.35 * raised;
  return p;
}
/** Grabbed: her own bearing, with the arm she throws up kept clear of cheek and glasses. */
function armPastGlasses(id: string): Movement {
  return t => {
    const p = motions['civ-grabbed'](t),
      flail = pulse(0.039, 0.297, 0.673, t);
    personalize(p, id, 'civ-grabbed', t);
    fieldBearing(p, id, 'civ-grabbed', t);
    p.armL[0] -= 1.05 * flail;
    p.armL[2] -= 0.2 * flail;
    return p;
  };
}
/** Clips one figure plays its own way, complete with its bearing. */
const personal: Record<string, Record<string, Movement>> = {
  'npc.mrs-alvarez': { 'civ-grabbed': wrench },
  'npc.civilian-woman-b': { 'civ-grabbed': armPastGlasses('npc.civilian-woman-b') },
  'npc.civilian-woman-b.aftermath': { 'civ-grabbed': armPastGlasses('npc.civilian-woman-b.aftermath') },
  'npc.civilian-man-a': { 'civ-grabbed': strugglePastFace },
  'npc.civilian-man-a.aftermath': { 'civ-grabbed': strugglePastFace },
  'npc.dale.aftermath': {
    'npc-bang': bangClear,
    walk: amble('walk', 1),
    'npc-walk': amble('npc-walk', 1),
    'npc-walk-relaxed': amble('npc-walk-relaxed', 0.72),
  },
  'npc.lab-guard': guard,
  'npc.national-guard': soldier,
  'npc.police-officer': officer,
  'npc.paramedic': medic,
  'npc.lab-tech-a': labTech,
  'npc.lab-tech-b': { ...labTech, 'npc-stand-back': standBack },
};

/** Whole-body passes of one figure, run last. Whoever has none crawls on hands and knees; turnout gear has its own crawl. */
const finish: Partial<Record<string, typeof poseMedic>> = { 'npc.paramedic': poseMedic, 'npc.helicopter-pilot': poseCrawl, 'npc.rosa.aftermath': poseRosa, 'npc.civilian-adult-f': (...body) => poseSkirt(...body, 0.24, 0.14, 0.42, 0.49), 'npc.civilian-woman-a': (...body) => poseSkirt(...body, 0.3), 'npc.mia.aftermath': poseMia, 'npc.civilian-woman-b': poseTrouserCrawl, 'npc.civilian-woman-b.aftermath': poseTrouserCrawl, 'npc.depot-clerk': poseDepotClerk, 'npc.mrs-alvarez': poseGardener, 'npc.lab-guard': poseGuard, 'npc.lab-tech-a': poseLabTech, 'npc.lab-tech-b': (...body) => poseLabTech(...body, true), 'npc.shelter-survivor.bandaged': poseClerk, 'npc.shelter-survivor.lying': poseBushyHair, 'npc.shelter-survivor.sitting': poseBushyHair, 'npc.civilian-man-a': poseTrouserCrawl, 'npc.civilian-man-a.aftermath': poseTrouserCrawl, 'npc.marcus.aftermath': poseTrouserCrawl, 'npc.sam.aftermath': (...body) => poseCrawl(...body, true), 'npc.mr-okafor.aftermath': poseTrouserCrawl };

/** A hit leaves the standing pose over the first rows instead of jumping there. */
const easeInRows = 10;
/** Rounds of 1-2-1 averaging over the rows of a clip whose joints outrun the frame rate. */
const softened: Record<string, number> = {
  flung: 6,
  'npc-wave': 2,
  'ally-swing': 4,
  hurt: 3,
  'stagger-left': 3,
  'stagger-right': 3,
};
function soften(poses: Pose[], rounds: number): void {
  const joints = new Set(poses.flatMap(pose => Object.keys(pose)));
  for (let round = 0; round < rounds; round++)
    for (const joint of joints) {
      const rows = poses.map(pose => [0, 1, 2, 3, 4, 5].map(i => pose[joint]?.[i] ?? 0));
      for (let f = 1; f < poses.length - 1; f++)
        poses[f][joint] = rows[f].map((v, i) => (rows[f - 1][i] + 2 * v + rows[f + 1][i]) / 4) as unknown as Pose[string];
    }
}
function easeFrom(pose: Pose, from: Pose, share: number): void {
  for (const part of new Set([...Object.keys(from), ...Object.keys(pose)])) {
    const a = from[part] ?? [],
      b = pose[part] ?? [];
    pose[part] = [0, 1, 2, 3, 4, 5].map(i => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * share) as unknown as Pose[string];
  }
}

const sitRow = (name: string) => (name.startsWith('npc-sit@') ? Number(name.slice(8)) : -1);

/** Assemble absolute joint-world matrices in the original palette order.
 * Keep the shared clip immutable, including after a quality switch. */
export function civilianPoseAtlas(baked: PreparedCivilian, model: Group, id: string): Clip {
  const clip = baked.clip;
  const { parts, binds: rigBinds } = facePalette(baked, model);
  const hit = campaignAtlases.get(clip);
  if (hit) return hit;
  const parents = parts.map(name => parts.indexOf(model.getObjectByName(name)?.parent?.name ?? '')),
    pivot = assetView(id)?.shoulderPivot,
    shoulders = pivot && drawnShoulders(rigBinds, parts, parents, pivot),
    binds = shoulders?.binds ?? rigBinds,
    frames = civilianPoseNames.length * framesPerClip,
    matrices = new Float32Array(frames * parts.length * 16);
  const local = parts.map((name, i) => {
    const parent = parents[i];
    if (parent >= i) throw new Error('Parent must precede ' + name + ' in the pose palette');
    const m = new Matrix4().fromArray(rigBinds, i * 16).invert();
    if (parent >= 0) m.premultiply(new Matrix4().fromArray(rigBinds, parent * 16));
    const at = new Vector3(),
      q = new Quaternion(),
      size = new Vector3();
    m.decompose(at, q, size);
    return { parent, at, q, size };
  });
  const world = parts.map(() => new Matrix4());
  const looseCloth = looseClothJoint(assetView(id), parts),
    geared = assetView(id)?.turnoutGear,
    skirt = assetView(id)?.hangingSkirt && skirtPoints(baked.geometry, parts);
  const points = floorSamples(baked, parts, binds, looseCloth);
  const sitSolver = seatedRows(parts, local, points, id);
  const scale = new Vector3(),
    rotation = new Quaternion(),
    euler = new Euler(),
    v = new Vector3();
  for (const [index, name] of civilianPoseNames.entries()) {
    const row = sitRow(name), own = personal[id]?.[name];
    const sample = row >= 0 ? sitSolver(row) : (own ?? motions[name]);
    if (!sample) throw new Error('Missing civilian motion ' + name);
    const floor = /^(civ-grabbed|crawl|die|death-|knockdown|flung|get-up|infection-collapse|infection-rise)/.test(name);
    const as = row >= 0 ? 'npc-sit' : name;
    const poses = Array.from({ length: framesPerClip }, (_, f) => {
      const t = f / (framesPerClip - 1),
        pose = sample(t);
      if (!own) {
        personalize(pose, id, as, t);
        fieldBearing(pose, id, as, t);
      }
      balanceGaze(pose, id, as);
      if (/^(hurt|stagger-)/.test(name) && f < easeInRows) easeFrom(pose, motions.idle(0), ease(0, easeInRows, f));
      return pose;
    });
    if (softened[name]) soften(poses, softened[name]);
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1),
        pose = poses[f];
      const face = residentExpression(as, t);
      for (let i = 0; i < parts.length; i++) {
        const { at, q, size, parent } = local[i];
        const move = pose[parts[i]];
        v.copy(at);
        rotation.copy(q);
        if (move) {
          const [x, y, z, dx = 0, dy = 0, dz = 0] = move;
          v.x += dx;
          v.y += dy;
          v.z += dz;
          rotation.setFromEuler(euler.set(x, y, z, 'YXZ')).premultiply(q);
        }
        scale.copy(size);
        if (i >= clip.parts.length) moveFeature(parts[i], face, v, scale);
        world[i].compose(v, rotation, scale);
        if (parent >= 0) world[i].premultiply(world[parent]);
      }
      shoulders?.correct(world);
      if (floor) settle(world, points);
      else if (bracedStance(name)) settle(world, points, 0.001);
      else if (/^(ally-swing|npc-cower|infection-stagger|parcel-walk)$/.test(name)) settle(world, points, 0.001, true);
      const offset = (index * framesPerClip + f) * parts.length;
      for (let i = 0; i < world.length; i++) world[i].toArray(matrices, (offset + i) * 16);
    }
  }
  if (geared) poseTurnout({ ...clip, parts, binds }, matrices, civilianPoseNames, points, assetView(id)?.clearVisor);
  shiftWeight({ ...clip, parts, binds }, matrices, civilianPoseNames);
  settleLimbs({ ...clip, parts, binds }, matrices, points, civilianPoseNames);
  poseSupportedRise({ ...clip, parts, binds }, matrices, points, civilianPoseNames, assetView(id)?.kneeFold, assetView(id)?.sitBack, assetView(id)?.sitBack ? baked.geometry : undefined);
  if (!geared) poseInfectedRise({ ...clip, parts, binds }, matrices, civilianPoseNames, points);
  const lastPass = finish[id] ?? (geared ? undefined : poseCrawl);
  lastPass?.({ ...clip, parts, binds, looseCloth, skirt, drapedSkirt: skirtDrape(assetView(id)) }, matrices, civilianPoseNames, points);
  hangArms({ ...clip, frames, parts, binds }, matrices, baked.geometry, civilianPoseNames, relaxed);
  const kneeCrawl = lastPass ? { palm: lowestPalm(matrices, parts), planted: true as const } : clip.kneeCrawl;
  const result: SkinnedCrowdClip = { ...clip, looseCloth, skirt, drapedSkirt: skirtDrape(assetView(id)), lapApron: assetView(id)?.lapApron, frames, matrices, parts, binds, highStep: assetView(id)?.highStep, kneeCrawl, shoulderCut: assetView(id)?.shoulderCut, shoulderWound: assetView(id)?.shoulderWound, stumpCaps: assetView(id)?.stumpCaps, closedShoulder: assetView(id)?.closedShoulder, headCut: assetView(id)?.headCut, cutInset: assetView(id)?.cutInset, elbowTwist: assetView(id)?.elbowTwist };
  const cloth = clothLayer(result, assetView(id));
  result.palms = palmHulls(baked.geometry, result);
  result.bearing = crawlHulls(baked.geometry, result);
  lowerPalms(result, civilianPoseNames, cloth);
  restHandsOnLap(result, matrices, baked.geometry, civilianPoseNames, points, cloth);
  restOnRoad(result, matrices, baked.geometry, civilianPoseNames, cloth, assetView(id)?.evenFalls);
  bearOnCloth(result, baked.geometry, civilianPoseNames);
  if (result.elbowTwist) for (let frame = 0; frame < frames; frame++) unwindElbows(matrices, result, frame * parts.length * 16);
  campaignAtlases.set(clip, result);
  return result;
}

/** Wrist height of the planted hand on her knee crawl, so a blow from the ground keeps that palm on the road. */
function lowestPalm(matrices: Float32Array, parts: string[]): number {
  const start = civilianPoseNames.indexOf('crawl') * framesPerClip;
  let low = Infinity;
  for (let f = 0; f < framesPerClip; f++)
    for (const hand of ['handL', 'handR']) low = Math.min(low, matrices[((start + f) * parts.length + parts.indexOf(hand)) * 16 + 13]);
  return low;
}

type Local = { parent: number; at: Vector3; q: Quaternion; size: Vector3 };
/** Seated rows for `sitRowLifts`, solved for one body: per row the thigh angle that puts the lowest foot vertex where it stands in `idle`. */
function seatedRows(parts: string[], local: Local[], points: number[][], id: string): (row: number) => Movement {
  const feet = ['footL', 'footR', 'toesL', 'toesR', 'shinL', 'shinR'].map(n => parts.indexOf(n)).filter(i => i >= 0);
  const hipPart = parts.indexOf('hip');
  /** Hip height and lowest foot vertex of one pose (root at 0), the same composition as the atlas loop. */
  const measure = (pose: Pose) => {
    const w = parts.map(() => new Matrix4()),
      e = new Euler(),
      r = new Quaternion(),
      at = new Vector3();
    for (let i = 0; i < parts.length; i++) {
      const l = local[i],
        move = pose[parts[i]];
      at.copy(l.at);
      r.copy(l.q);
      if (move) {
        const [x, y, z, dx = 0, dy = 0, dz = 0] = move;
        at.x += dx;
        at.y += dy;
        at.z += dz;
        r.setFromEuler(e.set(x, y, z, 'YXZ')).premultiply(l.q);
      }
      w[i].compose(at, r, l.size);
      if (l.parent >= 0) w[i].premultiply(w[l.parent]);
    }
    let low = Infinity;
    for (const i of feet) {
      const m = w[i].elements,
        p = points[i];
      for (let j = 0; j < p.length; j += 3) low = Math.min(low, p[j] * m[1] + p[j + 1] * m[5] + p[j + 2] * m[9] + m[13]);
    }
    return { hip: hipPart >= 0 ? w[hipPart].elements[13] : 0, low };
  };
  const posed = (name: string, t: number, pose = motions[name](t)) => {
    personalize(pose, id, name, t);
    fieldBearing(pose, id, name, t);
    balanceGaze(pose, id, name);
    return pose;
  };
  const standing = measure(posed('idle', 0)).low,
    seated = measure(posed('npc-sit', 0)).hip;
  const thighs = new Map<number, number>();
  /** The seated row for `sitRowLifts[row]`: bisect the thigh angle until the lowest foot vertex is at its standing height. */
  const sitSolver = (row: number): Movement => {
    if (!thighs.has(row)) {
      const want = standing - (sitHipHeight + sitRowLifts[row] - seated);
      const at = (a: number) => measure(posed('npc-sit', 0, seatedAt(0, a))).low - want;
      let lo = -0.9,
        hi = 1.1;
      const rising = at(hi) > at(lo);
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        if (at(mid) > 0 === rising) hi = mid;
        else lo = mid;
      }
      thighs.set(row, (lo + hi) / 2);
    }
    const a = thighs.get(row)!;
    return t => seatedAt(t, a);
  };
  return sitSolver;
}
