import { Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../assets/crowd';
import { alphaCrowdClips, civilianClips, framesPerClip, infectedClips } from './crowdClipNames';
import { premultiplyRow, skinnedVertexMatrix } from './skinnedCrowd';

/**
 * r2-corpse (G-14). The authored death clips end in poses the rigs cannot carry: the hip 0.6 m above the floor,
 * knees and elbows folded to points, wrists bent at the sky and the Alpha's arm joints sitting a metre away from the
 * mesh limbs they drive (pointed or folded limbs, 1.5-1.9 m tall corpses). Every humanoid death clip is therefore
 * re-posed once on the clip matrices: the end pose is the model's own rest pose (the pose its skin weights were built
 * for) rigidly laid on the floor, with each whole limb (arm+forearm+hand, leg+shin+foot) turned as one rigid unit about
 * its shoulder/hip so its real mesh axis lies flat. No limb can fold and no skin triangle can stretch. The authored
 * fall is blended into it (weight s per frame), which keeps the live dying figure and the frozen corpse on the same
 * rows and the hand-over seamless.
 *   death-back    face up, arms and legs slightly open, head toward -x (Alphas, `prone`: face down; their front shows
 *                 the maw and glowing growths; bodies with `supineFalls` stay face up)
 *   death-side    face up, one arm out, legs apart (the asymmetric variant)
 *   death-crumple face down, arms thrown up beside the head
 * The lowest drawn vertex of the real geometry is then set on the floor, so a corpse neither floats nor sinks.
 * Mesh, skin weights, UVs and triangle counts are untouched.
 */
const deaths = ['death-back', 'death-side', 'death-crumple'] as const;
type Death = (typeof deaths)[number] | 'die';
const humanoid = [
  'hip',
  'torso',
  'head',
  'armL',
  'armR',
  'foreArmL',
  'foreArmR',
  'handL',
  'handR',
  'legL',
  'legR',
  'shinL',
  'shinR',
  'footL',
  'footR',
];
const repaired = new WeakMap<CrowdClip, { prone: boolean }>();
/** Distance (m) a repaired Alpha reaches from its feet along the floor; corpse placement keeps that strip clear. */
export const deathReach = new WeakMap<CrowdClip, number>();
export interface DeathPoseRepair {
  prone: boolean;
  reach: number;
}
/** Restore the worker's completed repair after its pose buffers are transferred. */
export function registerDeathPoseRepair(clip: CrowdClip, repair: DeathPoseRepair): void {
  repaired.set(clip, { prone: repair.prone });
  deathReach.set(clip, repair.reach);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Share of the lying pose at `frame` of a death clip that starts at `first`: the fall plays, then settles. */
export const deathWeight = (frame: number, first: number) =>
  smooth(Math.max(0, Math.min(1, ((frame - first) / (framesPerClip - 1) - 0.2) / 0.6)));

/** Rotation that lays a standing rest figure (up +y, face +x) on the floor with its head toward -x. */
function lying(death: Death, prone: boolean): Matrix4 {
  const toBack = new Matrix4().makeRotationZ(Math.PI / 2); // face up
  const roll = prone || death === 'death-crumple' ? Math.PI : 0;
  return new Matrix4().makeRotationFromEuler(new Euler(roll, 0, 0)).multiply(toBack);
}
/** Angle (degrees) from the feet direction at which a limb lies; side = +1 (z+) or -1. */
const spread: Record<Death, { arm: (side: number) => number; leg: (side: number) => number }> = {
  'death-back': { arm: () => 20, leg: () => 9 },
  'death-side': { arm: side => (side > 0 ? 50 : 15), leg: side => (side > 0 ? 24 : 4) },
  'death-crumple': { arm: () => 40, leg: () => 14 },
  die: { arm: side => (side > 0 ? 88 : 62), leg: () => 20 },
};
/** The massive body: sprawled sideways it throws one arm up and one leg out. */
const broad: Partial<typeof spread> = {
  'death-side': { arm: side => (side > 0 ? 140 : 35), leg: side => (side > 0 ? 38 : 2) },
};
/** How a massive body goes down, radians: `lean` tips it over one foot halfway, `turn` is the heading it ends up on. */
const topple: Partial<Record<Death, { lean: number; turn: number }>> = {
  'death-side': { lean: 0.34, turn: 0.4 },
  die: { lean: -0.2, turn: -0.3 },
};
/** A knuckle-walker (rest spine further off vertical than any standing figure: the gorilla) lies face down with its long
 * arms flung out toward the head and its legs splayed, the silhouette that reads as a great ape rather than a dark lump. */
const sprawl: Record<Death, { arm: (side: number) => number; leg: (side: number) => number }> = {
  'death-back': { arm: side => (side > 0 ? 125 : 100), leg: () => 28 },
  'death-side': { arm: side => (side > 0 ? 150 : 85), leg: side => (side > 0 ? 36 : 14) },
  'death-crumple': { arm: side => (side > 0 ? 95 : 135), leg: side => (side > 0 ? 20 : 32) },
  die: { arm: () => 100, leg: () => 24 },
};
const limbs = [
  ['armL', 'foreArmL', 'handL', 'arm', 1],
  ['armR', 'foreArmR', 'handR', 'arm', -1],
  ['legL', 'shinL', 'footL', 'leg', 1],
  ['legR', 'shinR', 'footR', 'leg', -1],
] as const;
/** One humanoid rig being laid down: clip matrices, part indices, rest world matrices and the cached limb axes. */
interface DeathRig {
  clip: CrowdClip;
  geometry: BufferGeometry | undefined;
  prone: boolean;
  /** Falls backward onto its back; only the crumple ends face down. */
  supineFalls: boolean;
  P: number;
  index: Record<string, number>;
  m: number[];
  rest: (Matrix4 | null)[];
  spineRest: Vector3;
  /** Knuckle-walking rest pose: lays its limbs out by `sprawl`. */
  knuckles: boolean;
  axes: Map<number, Vector3>;
}
/** Repairs the three humanoid death clips in place. Returns false when the rig is not a human (animals keep their own fall). */
export function repairDeathPoses(
  clip: CrowdClip,
  geometry?: BufferGeometry,
  options: { prone?: boolean; supineFalls?: boolean | 'authored' } = {},
): boolean {
  const prone = !!options.prone,
    done = repaired.get(clip);
  if (done) return done.prone === prone;
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips, civilianClips].find(
    list => list.length * framesPerClip === clip.frames,
  );
  if (!names || !clip.binds) return false;
  const P = clip.parts.length,
    index = Object.fromEntries(clip.parts.map((name, i) => [name, i])) as Record<string, number>;
  if (humanoid.some(name => index[name] === undefined)) return false;
  // Animal rigs carry the human joints too but keep their own authored fall (quadruped joints: body/neck/tail).
  if (index.body !== undefined || index.neck !== undefined || index.legFL !== undefined) return false;
  // Only figures whose rest pose stands upright can be laid down this way (the crawler's rest pose is already on all fours).
  const restAt = (name: string) => {
    const w = new Matrix4().fromArray(clip.binds as unknown as number[], index[name] * 16);
    return new Vector3().setFromMatrixPosition(w.invert());
  };
  const spineRest = restAt('head').sub(restAt('hip'));
  // A prone body (Alpha, knuckle-walking gorilla) is straightened about the hip first, so its hunch may exceed this.
  const knuckles = spineRest.y < 1.2 * Math.hypot(spineRest.x, spineRest.z);
  if (knuckles && !prone) return false;
  repaired.set(clip, { prone });
  const m = clip.matrices as unknown as number[],
    binds = clip.binds as unknown as number[];
  // Rest world matrices (inverse binds); a part without a usable bind keeps its authored pose.
  const rest = clip.parts.map((_, p) => {
    const w = new Matrix4().fromArray(binds, p * 16);
    return Math.abs(w.determinant()) > 1e-9 ? w.invert() : null;
  });
  const rig: DeathRig = {
    clip,
    geometry,
    prone,
    supineFalls: options.supineFalls === true,
    P,
    index,
    m,
    rest,
    spineRest,
    knuckles,
    axes: new Map(),
  };
  for (const death of deaths) layDeath(rig, death, names.indexOf(death) * framesPerClip);
  // The plain fall props a massive trunk on nothing, so those bodies lay it down on its back; other upright bodies
  // reuse death-back, or theirs rose off the ground again at the end.
  const row = framesPerClip * P * 16,
    back = names.indexOf('death-back') * row,
    plain = names.indexOf('die') * row;
  if (options.supineFalls === 'authored' && plain >= 0) for (let i = 0; i < row; i++) m[back + i] = m[plain + i];
  else if (rig.supineFalls && plain >= 0) layDeath(rig, 'die', names.indexOf('die') * framesPerClip);
  else if (!prone && plain >= 0) for (let i = 0; i < row; i++) m[plain + i] = m[back + i];
  if (clip.headSink) settleCollapse(rig, names, back / (P * 16));
  if ((clip.limpFalls === 'shins' || clip.limpFalls === 'rolled'))
    for (const [i, name] of names.entries()) if (/^(die|death-|knockdown|flung|get-up|infection-(collapse|rise))/.test(name)) keepBones(rig, i * framesPerClip);
  // Alpha corpse-placement strip: furthest joint from the feet along the floor in the face-down pose.
  const last = names.indexOf('death-back') * framesPerClip + framesPerClip - 1;
  const feet = new Vector3()
    .fromArray(m, (last * P + index.footL) * 16 + 12)
    .add(new Vector3().fromArray(m, (last * P + index.footR) * 16 + 12))
    .multiplyScalar(0.5);
  let reach = 0;
  for (const name of ['head', 'handL', 'handR'])
    reach = Math.max(reach, Math.hypot(m[(last * P + index[name]) * 16 + 12] - feet.x, m[(last * P + index[name]) * 16 + 14] - feet.z));
  deathReach.set(clip, reach);
  return true;
}
/** A collapse ends in the same flat pose as a fall onto the back, and the rise starts from it: its own end pose
 * leaves one side of a big-headed body standing in the air. */
function settleCollapse({ P, m }: DeathRig, names: readonly string[], back: number): void {
  const collapse = names.indexOf('infection-collapse') * framesPerClip,
    rise = names.indexOf('infection-rise') * framesPerClip;
  if (collapse < 0 || rise < 0) return;
  const flat = (back + framesPerClip - 1) * P;
  const toward = (frame: number, share: number) => {
    for (let p = 0; p < P && share > 0; p++) {
      current.fromArray(m, (frame * P + p) * 16).decompose(p1, q1, s1);
      target.fromArray(m, (flat + p) * 16).decompose(p2, q2, s2);
      current.compose(p1.lerp(p2, share), q1.slerp(q2, share), s1.lerp(s2, share)).toArray(m, (frame * P + p) * 16);
    }
  };
  const thrown = ['knockdown', 'flung'].map(name => names.indexOf(name) * framesPerClip),
    up = names.indexOf('get-up') * framesPerClip;
  for (let f = 0; f < framesPerClip; f++) {
    const t = f / (framesPerClip - 1);
    for (const first of thrown) if (first >= 0) toward(first + f, smooth(Math.max(0, Math.min(1, (t - 0.55) / 0.4))));
    if (up >= 0) toward(up + f, 1 - smooth(Math.min(1, t / 0.2)));
    toward(collapse + f, smooth(Math.max(0, Math.min(1, (t - 0.35) / 0.5))));
    toward(rise + f, 1 - smooth(Math.min(1, t / 0.3)));
  }
}
const bones = [
  ['torso', 'hip'],
  ['head', 'torso'],
  ...['L', 'R'].flatMap(s => [
    ['arm' + s, 'torso'],
    ['foreArm' + s, 'arm' + s],
    ['hand' + s, 'foreArm' + s],
    ['leg' + s, 'hip'],
    ['shin' + s, 'leg' + s],
    ['foot' + s, 'shin' + s],
  ]),
];
/** A fall turns the body over, and joints blended one by one cut the corner: arms shrank to half their length
 * halfway onto the face. Hang every joint from its parent again. */
function keepBones({ P, m, index, rest }: DeathRig, first: number): void {
  for (let frame = first; frame < first + framesPerClip; frame++)
    for (const [part, parent] of bones) {
      const joint = rest[index[part]],
        root = rest[index[parent]];
      if (!joint || !root) continue;
      p1.setFromMatrixPosition(joint).applyMatrix4(target.copy(root).invert());
      p1.applyMatrix4(current.fromArray(m, (frame * P + index[parent]) * 16));
      p1.toArray(m, (frame * P + index[part]) * 16 + 12);
    }
}
/** Rest axis of a limb unit: from its root joint to the centre of the vertices owned by the unit's parts. */
function limbAxis({ geometry, prone, rest, axes }: DeathRig, root: number, unit: number[], origin = root): Vector3 {
  const key = root * 100 + unit[0];
  const cached = axes.get(key);
  if (cached) return cached.clone();
  const out = new Vector3(),
    joint = new Vector3().setFromMatrixPosition(rest[origin] ?? new Matrix4());
  if (geometry && prone) {
    const position = geometry.getAttribute('position'),
      parts = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index');
    const emissive = geometry.getAttribute('_emissive'),
      vein = geometry.getAttribute('_vein'),
      packed = !!geometry.getAttribute('_parts');
    let n = 0;
    if (position && parts)
      for (let i = 0; i < position.count; i++) {
        if (!unit.includes(parts.getX(i))) continue;
        const z = packed ? parts.getZ(i) : (emissive?.getX(i) ?? 0),
          w = packed ? parts.getW(i) : (vein?.getX(i) ?? 0);
        if (z > 1.5 || w >= 1024) continue;
        out.x += position.getX(i);
        out.y += position.getY(i);
        out.z += position.getZ(i);
        n++;
      }
    if (n) out.multiplyScalar(1 / n).sub(joint);
  }
  if (out.length() < 0.05) {
    const end = rest[unit[unit.length - 1]];
    if (end) out.setFromMatrixPosition(end).sub(joint);
  }
  axes.set(key, out.clone());
  return out;
}
const current = new Matrix4(),
  swayed = new Matrix4(),
  target = new Matrix4(),
  p1 = new Vector3(),
  p2 = new Vector3(),
  s1 = new Vector3(),
  s2 = new Vector3(),
  q1 = new Quaternion(),
  q2 = new Quaternion();
/** Lay one death clip flat on the floor and blend its frames onto that pose. */
function layDeath(rig: DeathRig, death: Death, first: number): void {
  const { geometry, prone, P, m, clip } = rig;
  const last = first + framesPerClip - 1,
    lie = lying(death, prone && !rig.supineFalls);
  // First pass flat; second pass lets each limb slope down until its end meets the floor. A body still thicker than 0.9 m
  // (the hunched Alpha) also tries lowering the head end, and keeps the flattest result.
  const settle = (pitch: number) => {
    const flat = lay(rig, death, lie, last, [], pitch);
    const tilts = flat.reach.map((length, k) => {
      if (length <= 0) return 0;
      // The heavy palms sit below the wrist. Allow for their thickness
      // before rolling the arm down, so they don't prop up the ribcage.
      const padRatio = rig.knuckles ? (limbs[k][3] === 'arm' ? 0.276 : 0.092) : 0.15;
      const slope = (flat.heights[k] + flat.drop) / length - padRatio;
      return Math.asin(Math.max(0, Math.min(prone ? 0.85 : 0.5, slope)));
    });
    return { ...(geometry ? lay(rig, death, lie, last, tilts, pitch) : flat), tilts, pitch };
  };
  let best = settle(0);
  if (geometry)
    for (const degrees of [10, 20, 30, 40, 50]) {
      if (best.extent < (prone ? 0.9 : 1)) break;
      const tried = settle((degrees * Math.PI) / 180);
      if (tried.extent < best.extent - (prone ? 0.01 : 0.1)) best = tried;
    }
  // The search samples ~2500 vertices; the floor itself is fitted on every vertex of the chosen pose.
  const { lifted, drop } = geometry ? lay(rig, death, lie, last, best.tilts, best.pitch, true) : best;
  // A massive body gives way slowly: its authored fall plays at half pace while the lying pose takes over all through the clip.
  const slow = rig.supineFalls,
    authored = slow ? m.slice(first * P * 16, (last + 1) * P * 16) : m;
  for (let frame = first; frame <= last; frame++) {
    if (slow) {
      const at = (frame - first) * 0.5,
        a = Math.floor(at);
      for (let i = 0; i < P * 16; i++)
        m[frame * P * 16 + i] = authored[a * P * 16 + i] + (authored[(a + 1) * P * 16 + i] - authored[a * P * 16 + i]) * (at - a);
    }
    const s = slow ? smooth(Math.min(1, (frame - first) / (framesPerClip - 3))) : deathWeight(frame, first);
    if (s < 1e-3) continue;
    const fall = slow && topple[death];
    if (fall) {
      // The outer edge of the foot it tips over stays on the floor.
      const edge = Math.sign(fall.lean) * 0.55;
      swayed
        .makeRotationY(fall.turn * s)
        .multiply(current.makeTranslation(0, 0, edge))
        .multiply(target.makeRotationX(fall.lean * Math.sin(Math.PI * s) * (1 - s) * 1.3))
        .multiply(current.makeTranslation(0, 0, -edge));
    }
    for (let p = 0; p < P; p++) {
      const w = lifted[p];
      if (!w || clip.parts[p] === 'root') continue;
      current.fromArray(m, (frame * P + p) * 16);
      target.copy(w).premultiply(new Matrix4().makeTranslation(0, drop, 0));
      current.decompose(p1, q1, s1);
      target.decompose(p2, q2, s2);
      current.compose(p1.lerp(p2, s), q1.slerp(q2, s), s1.lerp(s2, s));
      if (fall) current.premultiply(swayed);
      current.toArray(m, (frame * P + p) * 16);
    }
  }
}
/** Lay the rest pose on the floor, then find how far its lowest real vertex is from y = 0. */
function lay(rig: DeathRig, death: Death, lie: Matrix4, last: number, tilts: number[], pitch = 0, exact = false) {
  const { rest, index } = rig;
  const lifted = rest.map(w => (w ? lie.clone().multiply(w) : null));
  const reach: number[] = [],
    heights: number[] = [];
  // Turn each limb around its root joint. A knuckle walker's long arms keep
  // the same shoulder-to-wrist direction across LODs, even when decimation
  // moves the vertex centroid toward the elbow. Reach uses twice the midpoint.
  const hipAt = new Vector3().setFromMatrixPosition(lifted[index.hip]!);
  // A face-up body with a soft head of hair straightens its back; face down it already lies flat.
  const soft = !!rig.clip.headSink && death !== 'death-crumple';
  const straightenRotation = straightenUpper(rig, lifted, lie, hipAt, pitch, soft);
  limbs.forEach(([root, mid, end, kind, nominal], limbIndex) => {
    const unit = [index[root], index[mid], index[end]],
      joint = new Vector3().setFromMatrixPosition(lifted[index[root]]!);
    const side = Math.sign(joint.z - hipAt.z) || nominal;
    const shoulder = rig.rest[index[root]],
      wrist = rig.rest[index[end]];
    const axis =
      rig.knuckles && kind === 'arm' && shoulder && wrist
        ? new Vector3().setFromMatrixPosition(wrist).sub(new Vector3().setFromMatrixPosition(shoulder)).multiplyScalar(0.5)
        : limbAxis(rig, index[root], unit);
    axis.applyMatrix4(new Matrix4().extractRotation(lie));
    if (kind === 'arm') axis.applyMatrix4(straightenRotation);
    if (axis.lengthSq() < 1e-8) {
      reach[limbIndex] = 0;
      heights[limbIndex] = joint.y;
      return;
    }
    reach[limbIndex] = 2 * axis.length();
    heights[limbIndex] = joint.y;
    const layout = (rig.supineFalls && broad[death]) || (rig.knuckles ? sprawl : spread)[death];
    const boot = rig.prone && !rig.supineFalls && !rig.knuckles && death === 'death-back' && kind === 'leg';
    const angle = ((boot ? 30 : kind === 'arm' ? layout.arm(side) : layout.leg(side)) * Math.PI) / 180;
    const tilt = tilts[limbIndex] ?? 0,
      want = new Vector3(Math.cos(tilt) * Math.cos(angle), -Math.sin(tilt), Math.cos(tilt) * side * Math.sin(angle));
    const full = new Quaternion().setFromUnitVectors(axis.normalize(), want),
      swing = axis.angleTo(want),
      limit = ((rig.prone ? 180 : kind === 'arm' ? (rig.clip.headSink ? 70 : 25) : 12) * Math.PI) / 180;
    const turn = new Matrix4().makeRotationFromQuaternion(swing > limit ? new Quaternion().slerp(full, limit / swing) : full);
    // Let each prone Alpha leg roll out at the hip. The boots rest on their
    // outer edges instead of propping up the body on two upright soles.
    if (boot) turn.premultiply(new Matrix4().makeRotationAxis(want, -side * 1.3));
    const about = new Matrix4()
      .makeTranslation(joint.x, joint.y, joint.z)
      .multiply(turn)
      .multiply(new Matrix4().makeTranslation(-joint.x, -joint.y, -joint.z));
    for (const p of unit) lifted[p]!.premultiply(about);
  });
  // A face-down knuckle-walker rests on its cheek: the head turns about the spine so the pale face shows in profile.
  if (rig.knuckles && lifted[index.head]) {
    const joint = new Vector3().setFromMatrixPosition(lifted[index.head]!),
      roll = ((death === 'death-side' ? -70 : 70) * Math.PI) / 180;
    lifted[index.head]!.premultiply(
      new Matrix4()
        .makeTranslation(joint.x, joint.y, joint.z)
        .multiply(new Matrix4().makeRotationX(roll))
        .multiply(new Matrix4().makeTranslation(-joint.x, -joint.y, -joint.z)),
    );
  }
  if (rig.knuckles) restTail(rig, lifted, hipAt, death);
  const { drop, extent } = floorFit(rig, lifted, last, exact);
  return { lifted, drop, reach, heights, extent };
}
/** The prehensile tail is weighted to the pack pivot. Rotate its curl
 * about the pelvis so the base stays attached through the roll. */
function restTail(rig: DeathRig, lifted: (Matrix4 | null)[], hip: Vector3, death: Death) {
  const tail = rig.index.backpackSocket;
  const bind = rig.rest[tail];
  if (!bind) return;
  const base = new Vector3().setFromMatrixPosition(rig.rest[rig.index.hip]!);
  const spreadRad = death === 'death-side' ? 0.66 : 0.43;
  const slopeRad = -0.29;
  lifted[tail] = new Matrix4()
    .makeTranslation(hip.x, hip.y, hip.z)
    .multiply(new Matrix4().makeRotationZ(slopeRad))
    .multiply(new Matrix4().makeRotationY(Math.PI + spreadRad))
    .multiply(new Matrix4().makeRotationX(-Math.PI / 2))
    .multiply(new Matrix4().makeTranslation(-base.x, -base.y, -base.z))
    .multiply(bind);
}
/** A hunched rest pose (Alpha) leans the chest 40-60 degrees off the pelvis: straighten the upper body about the hip first.
 * Returns the straightening rotation (the arms' axes turn with it). */
function straightenUpper(rig: DeathRig, lifted: (Matrix4 | null)[], lie: Matrix4, hipAt: Vector3, pitch: number, soft: boolean): Matrix4 {
  const { index, prone, spineRest } = rig;
  const upper = ['torso', 'head', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR'].map(name => index[name]);
  const spine = limbAxis(rig, index.hip, [index.torso, index.head], index.hip).applyMatrix4(new Matrix4().extractRotation(lie));
  let straighten = new Matrix4();
  // Only a hunched rest pose (Alpha) needs it; an upright figure turned about the hip shears the skirt/apron/shirt hem skinned to the torso against its thighs.
  const tilt0 = Math.atan2(Math.hypot(spineRest.x, spineRest.z), spineRest.y);
  if (spine.lengthSq() > 1e-8 && (prone || tilt0 > 0.8 || soft)) {
    const turnUp = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(spine.normalize(), new Vector3(-1, soft ? -0.14 : 0, 0).normalize()));
    straighten = new Matrix4()
      .makeTranslation(hipAt.x, hipAt.y, hipAt.z)
      .multiply(turnUp)
      .multiply(new Matrix4().makeTranslation(-hipAt.x, -hipAt.y, -hipAt.z));
  }
  // `pitch` lowers the head end about the hip (about +z, head toward -x): searched below for the flattest body.
  if (pitch)
    straighten = new Matrix4()
      .makeTranslation(hipAt.x, hipAt.y, hipAt.z)
      .multiply(new Matrix4().makeRotationZ(pitch))
      .multiply(new Matrix4().makeTranslation(-hipAt.x, -hipAt.y, -hipAt.z))
      .multiply(straighten);
  for (const p of upper) lifted[p]!.premultiply(straighten);
  return new Matrix4().extractRotation(straighten);
}
/** Drop (lowest skinned vertex to y = 0) and vertical extent of a laid pose; sampled unless `exact`. */
function floorFit(
  { geometry, clip, P, m }: DeathRig,
  lifted: (Matrix4 | null)[],
  last: number,
  exact: boolean,
): { drop: number; extent: number } {
  let drop = 0,
    extent = 0;
  if (geometry && geometry.getAttribute('_skin')) {
    const position = geometry.getAttribute('position'),
      skin = geometry.getAttribute('_skin');
    const parts = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index'),
      packed = !!geometry.getAttribute('_parts');
    const emissive = geometry.getAttribute('_emissive'),
      vein = geometry.getAttribute('_vein');
    const poseRows = new Float32Array(P * 16),
      row = new Float32Array(16);
    const scratch = {
      matrices: new Float32Array(P * 16),
      binds: clip.binds,
      parts: clip.parts,
      frames: 1,
      duration: 0,
    } as unknown as CrowdClip;
    lifted.forEach((w, p) =>
      (w ?? new Matrix4().fromArray(m, last * P * 16 + p * 16)).toArray(scratch.matrices as unknown as number[], p * 16),
    );
    premultiplyRow(scratch.matrices, poseRows, clip.binds!, 0, P, 0);
    let low = Infinity,
      high = -Infinity;
    const step = exact ? 1 : Math.max(1, Math.floor(position.count / 2500));
    for (let i = 0; i < position.count; i += step) {
      const z = packed ? parts!.getZ(i) : (emissive?.getX(i) ?? 0),
        w = packed ? parts!.getW(i) : (vein?.getX(i) ?? 0);
      if (z > 1.5 || w >= 1024) continue;
      const f = skinnedVertexMatrix(scratch, 0, parts as never, skin as never, i, row, poseRows, 1);
      let y = f[1] * position.getX(i) + f[5] * position.getY(i) + f[9] * position.getZ(i) + f[13];
      // Hair gives: the back of a big head rests in the road so that the body can lie on it.
      if (clip.headSink && parts!.getX(i) === clip.parts.indexOf('head')) y += clip.headSink;
      if (y < low) low = y;
      if (y > high) high = y;
    }
    if (Number.isFinite(low)) {
      drop = -low;
      extent = high - low;
    }
  }
  return { drop, extent };
}
