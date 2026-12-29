import { authoredSoles } from './footSoles';
import { lowerTread, type StreetHeight } from '../GroundField';
import { padHeight, pawLift, reachableAnkle, supportTime } from './pawSoles';
import { Box3, Mesh, Quaternion, Vector3, type Matrix4, type Object3D, type SkinnedMesh } from 'three';

/** Swinging paw clearance above the floor (m). */
const swingLift = 0.04;
/** Standing clips: a held paw re-steps once its authored spot is this far away (m); a step takes `stepTime` s and lifts `stepLift` m. */
const stepAt = 0.06,
  stepTime = 0.2,
  stepLift = 0.035,
  catchUpTime = 0.12;
/** Authored height of the sole at which a standing bird has picked its foot up (m). */
const raisedAt = 0.012;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Step height: up quickly, flat, down at the very end (a paw near the floor while it moves reads as sliding). */
const arc = (t: number) => stepLift * (1 - (2 * t - 1) ** 4);
type Foot = ReturnType<typeof pawFoot>[number];
/** The template rig a contact solver is built from. */
interface PawRig {
  root: Object3D;
  template: Object3D;
  body: SkinnedMesh | undefined;
  continuous: boolean;
  biped: boolean;
  declaredSoles: Record<string, number[][]> | undefined;
  origin: Vector3;
}
/** Skinned vertices (world) whose major bone hangs under `owner`. */
function weightedPoints(body: SkinnedMesh | undefined, owner: Object3D): Vector3[] {
  if (!body?.isSkinnedMesh) return [];
  const geometry = body.geometry,
    joints = geometry.getAttribute('skinIndex'),
    weights = geometry.getAttribute('skinWeight'),
    points: Vector3[] = [];
  for (let i = 0; i < joints.count; i++) {
    let major = 0;
    for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, major)) major = k;
    let bone: Object3D | null = body.skeleton.bones[joints.getComponent(i, major)];
    while (bone && bone !== owner) bone = bone.parent;
    if (bone) points.push(body.getVertexPosition(i, new Vector3()).applyMatrix4(body.matrixWorld));
  }
  return points;
}
/** Leg-local vertices of the weighted skin and of every rigid mesh under the leg (each indexed vertex once). */
function legVertices(original: Object3D, weighted: Vector3[]): Vector3[] {
  const vertices: Vector3[] = [];
  for (const point of weighted) vertices.push(original.worldToLocal(point.clone()));
  original.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const positions = node.geometry.attributes.position,
      indices = node.geometry.index;
    // Triangle indices repeat the same sole points. Retain each referenced
    // vertex once; every later minimum still considers the identical set.
    const seen = new Set<number>();
    for (let i = 0; i < (indices?.count ?? positions.count); i++) {
      const index = indices ? indices.getX(i) : i;
      if (seen.has(index)) continue;
      seen.add(index);
      vertices.push(original.worldToLocal(new Vector3().fromBufferAttribute(positions, index).applyMatrix4(node.matrixWorld)));
    }
  });
  return vertices;
}
/** One leg's contact state: paw point, sole vertices, knee/ankle pivots and the solver's runtime fields. */
function pawFoot(rig: PawRig, name: string) {
  const { root, template, body, continuous, biped, declaredSoles, origin } = rig;
  const leg = root.getObjectByName(name),
    original = template.getObjectByName(name);
  if (!leg || !original) return [];
  const bounds = new Box3();
  original.traverse(node => {
    if (node instanceof Mesh) bounds.expandByObject(node);
  });
  const weighted = weightedPoints(body, original);
  for (const point of weighted) bounds.expandByPoint(point);
  if (bounds.isEmpty()) return [];
  const sourcePaw = template.getObjectByName(name.replace('leg', biped ? 'foot' : 'paw'));
  // Live skinned dogs carry the same authored paw soles as the crowd rig.
  // A whole-leg bounding-box centre is not that paw's contact point.
  const solePoints = sourcePaw ? declaredSoles?.[sourcePaw.name]?.map(p => sourcePaw.localToWorld(new Vector3().fromArray(p))) : undefined;
  const paw = solePoints?.length
    ? solePoints.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(1 / solePoints.length)
    : bounds.getCenter(new Vector3()).setY(bounds.min.y);
  const vertices = legVertices(original, weighted);
  // Jointed legs (amb.dog/inf.dog: shoulder/hip -> fore-arm/shin -> paw) hang from a shoulder or hip joint: moving the leg
  // joint itself detaches the whole limb from the body, so their pin is a swing about it.
  // Live pets and continuous crowd skins can bend the knee; rigid crowd legs retain their original positional pin.
  let knee: Object3D | null = null;
  if (root === template || continuous)
    leg.traverse(node => {
      if (!knee && node !== leg && /^(foreArm|shin)/.test(node.name)) knee = node;
    });
  const originalKnee = knee ? original.getObjectByName((knee as Object3D).name) : undefined,
    pawKnee = originalKnee ? originalKnee.worldToLocal(paw.clone()) : null;
  // The lower limb's vertices on the knee (sampled): its drawn sole once the knee bends.
  const kneeVertices: Vector3[] = [];
  if (originalKnee)
    for (const point of solePoints?.length ? solePoints : weightedPoints(body, originalKnee))
      kneeVertices.push(originalKnee.worldToLocal(point.clone()));
  if (!solePoints?.length)
    originalKnee?.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const positions = node.geometry.attributes.position,
        indices = node.geometry.index,
        count = indices?.count ?? positions.count;
      for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 120)))
        kneeVertices.push(
          originalKnee.worldToLocal(
            new Vector3().fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(node.matrixWorld),
          ),
        );
    });
  // A skinned crowd has a real ankle in its private pose skeleton. Solve
  // to that pivot, then keep the drawn sole level; a knee-only endpoint
  // rotates a broad elephant foot across the ground during support.
  const ankleName = (
    { legFL: 'handL', legFR: 'handR', legBL: 'footL', legBR: 'footR', legL: 'footL', legR: 'footR' } as Record<string, string>
  )[name];
  const originalAnkle = continuous
    ? (original.getObjectByName(ankleName) ?? original.getObjectByName(name.replace('leg', 'paw')))
    : undefined;
  const ankle = originalAnkle ? root.getObjectByName(originalAnkle.name) : undefined;
  const pawAnkle = originalAnkle ? originalAnkle.worldToLocal(paw.clone()) : undefined;
  const ankleSoles = originalAnkle ? solePoints?.map(p => originalAnkle.worldToLocal(p.clone())) : undefined;
  const bindAnkle = originalAnkle?.getWorldQuaternion(new Quaternion()).premultiply(template.getWorldQuaternion(new Quaternion()).invert());
  const chainLength =
    originalAnkle && originalKnee
      ? original.getWorldPosition(new Vector3()).distanceTo(originalKnee.getWorldPosition(new Vector3())) +
        originalKnee.getWorldPosition(new Vector3()).distanceTo(originalAnkle.getWorldPosition(new Vector3()))
      : 0;
  // Declared soles are contact geometry: their world target is the actor's floor,
  // even when the imported bind pose leaves a rear paw below that plane.
  const sole = solePoints?.length ? 0 : paw.y - origin.y;
  return [
    {
      leg,
      vertices,
      chainLength,
      ankle,
      pawAnkle,
      ankleSoles,
      bindAnkle,
      neutral: template.worldToLocal(paw.clone()),
      jointed: knee !== null && pawKnee !== null,
      knee: knee as Object3D | null,
      pawKnee,
      kneeVertices,
      rest: leg.position.clone(),
      turned: new Quaternion(),
      kneeTurned: new Quaternion(),
      ankleTurned: new Quaternion(),
      turning: false,
      paw: original.worldToLocal(paw),
      reach: bounds.max.y - bounds.min.y,
      sole,
      planted: new Vector3(),
      correction: new Vector3(),
      release: new Vector3(),
      phase: -1,
      /** Last drawn paw point (world), standing-hold state and the current settle step (-1: none). */
      orientation: null as Quaternion | null,
      last: null as Vector3 | null,
      held: false,
      step: -1,
      from: new Vector3(),
      fadeStart: 0,
    },
  ];
}
/** Single-joint animal legs retain the authored rotations. A small positional
 * correction pins the paw during support, then eases away during swing. */
export class PawContacts {
  street?: StreetHeight;
  private readonly companionScale: number;
  private readonly corgi: boolean;
  private readonly pelvis?: Object3D;
  private readonly point = new Vector3();
  private readonly origin = new Vector3();
  private readonly offset = new Vector3();
  private readonly spot = new Vector3();
  private readonly forward = new Vector3();
  private readonly feet;
  private pelvisDrop = 0;
  private supportOffset = 0;
  private readonly pelvisHeight: number;
  private readonly liveSkin: boolean;
  private clip = '';
  constructor(
    private readonly root: Object3D,
    template = root,
  ) {
    this.corgi = !!template.getObjectByName('pawFL') && !template.getObjectByName('hip');
    const joint = this.corgi ? 'body' : 'hip';
    this.pelvis = root.getObjectByName(joint);
    this.pelvisHeight = template.getObjectByName(joint)?.position.y ?? 0;
    template.updateWorldMatrix(true, true);
    template.getWorldPosition(this.origin);
    const body = template.getObjectByName('skin_body') as SkinnedMesh | undefined;
    const skeleton = template.getObjectByName('root');
    this.companionScale = skeleton?.userData.companionScale ?? 0;
    const continuous = body?.isSkinnedMesh === true && (skeleton?.userData.crowdQuadruped === true || !!skeleton?.userData.animalSoles);
    // Crowd pose skeletons solve the same continuous skin as live actors.
    // Excluding them plants the baked moving paw, overextends support, and
    // drops the pelvis until stance ends in a whole-body snap.
    this.liveSkin = continuous;
    const biped = template.getObjectByName('root')?.userData.crowdQuadruped === true && !template.getObjectByName('legFL');
    const bipedPoints = biped ? authoredSoles(template) : undefined;
    const declaredSoles = bipedPoints
      ? Object.fromEntries(bipedPoints.map((points, side) => [side ? 'footR' : 'footL', points.map(p => p.toArray())]))
      : (template.getObjectByName('root')?.userData.animalSoles as Record<string, number[][]> | undefined);
    const rig: PawRig = { root, template, body, continuous, biped, declaredSoles, origin: this.origin };
    this.feet = (biped ? ['legL', 'legR'] : ['legFL', 'legFR', 'legBL', 'legBR']).flatMap(name => pawFoot(rig, name));
  }
  /** A texture/model or LOD handoff keeps world-space support points. */
  inherit(previous: PawContacts): void {
    this.clip = previous.clip;
    this.supportOffset = previous.supportOffset;
    for (const foot of this.feet) {
      const old = previous.feet.find(other => other.leg.name === foot.leg.name);
      if (!old) continue;
      foot.orientation = old.orientation?.clone() ?? null;
      foot.phase = old.phase;
      foot.held = old.held;
      foot.step = old.step;
      foot.fadeStart = old.fadeStart;
      foot.planted.copy(old.planted);
      foot.from.copy(old.from);
      foot.release.copy(old.release);
      foot.last = old.last ? (foot.last ?? new Vector3()).copy(old.last) : null;
    }
  }
  restore(): void {
    const pelvis = this.pelvis;
    if (pelvis) pelvis.position.y += this.pelvisDrop;
    this.pelvisDrop = 0;
    for (const foot of this.feet) {
      foot.leg.position.sub(foot.correction);
      foot.correction.set(0, 0, 0);
      if (foot.turning) {
        foot.leg.quaternion.copy(foot.turned);
        foot.knee?.quaternion.copy(foot.kneeTurned);
        foot.ankle?.quaternion.copy(foot.ankleTurned);
        foot.turning = false;
      }
    }
  }
  /** Scene Lab guard: the largest distance (cm) of a jointed leg's joint from its bind position on the parent. */
  limbGapCm(): number {
    let gap = 0;
    for (const foot of this.feet)
      if (foot.jointed) {
        const parent = foot.leg.parent!;
        parent.updateWorldMatrix(true, false);
        gap = Math.max(gap, foot.leg.getWorldPosition(this.offset).distanceTo(parent.localToWorld(this.point.copy(foot.rest))) * 100);
      }
    return gap;
  }
  /** Jointed legs: replace the positional pin with a two-joint solve (shoulder/hip and elbow/knee, bend plane kept)
   * that puts the paw on the same point, so the limb stays on the body. */
  private swing(foot: (typeof this.feet)[number], floor: number): void {
    if (!foot.jointed || !foot.knee || foot.correction.lengthSq() < 1e-12) return;
    const leg = foot.leg,
      knee = foot.knee,
      target = this.target.copy(foot.paw).applyMatrix4(leg.matrixWorld);
    leg.position.sub(foot.correction);
    foot.correction.set(0, 0, 0);
    leg.updateWorldMatrix(false, true);
    if (!foot.turning) {
      foot.turned.copy(leg.quaternion);
      foot.kneeTurned.copy(knee.quaternion);
      if (foot.ankle) foot.ankleTurned.copy(foot.ankle.quaternion);
      foot.turning = true;
    }
    if (this.placeAnkle(foot, target, floor)) return;
    this.solve(foot, target);
    // The bent lower limb's own lowest vertex must stay on the floor (the rigid-leg dip check cannot see the knee bend).
    let bottom = this.lowest(foot.kneeVertices, knee.matrixWorld);
    if (bottom < floor) {
      target.y += floor - bottom;
      this.solve(foot, target);
    }
    // One re-solve can leave the bent toe a few mm low (the knee re-aims); a second settles it.
    bottom = this.lowest(foot.kneeVertices, knee.matrixWorld);
    if (bottom < floor) {
      target.y += floor - bottom;
      this.solve(foot, target);
    }
  }
  /** Three-joint solve for a continuous skin: keep the actual ankle and sole together. */
  private placeAnkle(foot: (typeof this.feet)[number], world: Vector3, floor: number): boolean {
    if (!foot.ankle || !foot.pawAnkle || !foot.bindAnkle) return false;
    if (!foot.turning) {
      foot.turned.copy(foot.leg.quaternion);
      foot.kneeTurned.copy(foot.knee!.quaternion);
      foot.ankleTurned.copy(foot.ankle.quaternion);
      foot.turning = true;
    }
    const target = this.target.copy(world);
    if (foot.step >= 0) target.y = Math.max(target.y, floor + arc(foot.step));
    if (this.street) {
      // Shorten the stride before the 27 cm riser. Keep the rounded
      // toes on the same paving as the haunches during the long wait.
      const step = this.corgi && lowerTread(this.street, this.origin.x, this.origin.z);
      const pawClearance = 0.01;
      if (step) target.z = Math.max(step.edgeZ + pawClearance, target.z);
      const height = this.street(target.x, target.z);
      if (height !== null && Math.abs(height - floor) < 0.2) {
        target.y = height + Math.max(0, target.y - floor);
        floor = height;
      }
    }
    const heading = this.root.getWorldQuaternion(new Quaternion()).multiply(foot.bindAnkle);
    // A support sole keeps its world orientation as the body turns above it.
    const desired = foot.orientation ?? heading;
    const clearance = target.y - floor;
    target.sub(foot.pawAnkle.clone().multiply(foot.ankle.getWorldScale(new Vector3())).applyQuaternion(desired));
    if (this.corgi) {
      foot.leg.getWorldPosition(this.hip);
      // A turning shoulder can outrun the last plant before the opposite
      // diagonal pair lands. Flex the leg and lift the paw into a recovery step.
      if (this.companionScale && target.distanceTo(this.hip) > foot.chainLength && clearance < stepLift) {
        target.y += stepLift - clearance;
      }
      reachableAnkle(target, this.hip, foot.chainLength);
    }
    const orient = () => {
      foot.ankle!.quaternion.copy(foot.ankle!.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(desired));
      foot.ankle!.updateWorldMatrix(false, true);
    };
    this.solve(foot, target);
    orient();
    if (this.street) floor = padHeight(this.street, foot.ankle.matrixWorld, foot.ankleSoles ?? [], floor, this.offset);
    const bottom = this.lowest(foot.ankleSoles ?? [], foot.ankle.matrixWorld);
    if (bottom < floor) {
      // If the reach was clipped, lift the actual ankle, not the unreachable target.
      if (this.street) foot.ankle.getWorldPosition(target);
      target.y += floor - bottom;
      this.solve(foot, target);
      orient();
    }
    return true;
  }
  /** Exact Y component of Vector3.applyMatrix4, without unused X/Z work or arrays. */
  private lowest(vertices: readonly Vector3[], matrix: Matrix4): number {
    const e = matrix.elements;
    let bottom = Infinity;
    // Scene-graph transforms are affine. Their homogeneous divisor is exactly
    // one for every sole vertex; retain the general path for other matrices.
    if (e[3] === 0 && e[7] === 0 && e[11] === 0 && e[15] === 1) {
      for (const { x, y, z } of vertices) bottom = Math.min(bottom, e[1] * x + e[5] * y + e[9] * z + e[13]);
      return bottom;
    }
    for (const { x, y, z } of vertices) {
      const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      bottom = Math.min(bottom, (e[1] * x + e[5] * y + e[9] * z + e[13]) * w);
    }
    return bottom;
  }
  private solve(foot: (typeof this.feet)[number], target: Vector3): void {
    const leg = foot.leg,
      knee = foot.knee!;
    const hip = leg.getWorldPosition(this.hip),
      joint = knee.getWorldPosition(this.joint),
      paw = foot.ankle ? foot.ankle.getWorldPosition(this.paw) : this.pawWorld(foot, this.paw);
    const a = joint.distanceTo(hip),
      b = paw.distanceTo(joint),
      toTarget = this.axis.subVectors(target, hip),
      reach = toTarget.length();
    if (a < 1e-4 || b < 1e-4 || reach < 1e-4) return;
    const d = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-4, reach)),
      u = toTarget.divideScalar(reach);
    // Bend direction: the current knee offset off the hip->target line (falls back to the current hip->paw bend).
    const bend = this.bend.subVectors(joint, hip);
    bend.addScaledVector(u, -bend.dot(u));
    if (bend.lengthSq() < 1e-10) bend.subVectors(joint, paw).addScaledVector(u, -this.offset.subVectors(joint, paw).dot(u));
    if (bend.lengthSq() < 1e-10) return;
    bend.normalize();
    const along = (a * a + d * d - b * b) / (2 * d),
      knee2 = this.offset
        .copy(hip)
        .addScaledVector(u, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    this.rotateWorld(leg, this.from.subVectors(joint, hip), this.to.subVectors(knee2, hip));
    const joint2 = knee.getWorldPosition(this.joint),
      paw2 = foot.ankle ? foot.ankle.getWorldPosition(this.paw) : this.pawWorld(foot, this.paw);
    this.rotateWorld(knee, this.from.subVectors(paw2, joint2), this.to.subVectors(target, joint2));
  }
  /** The drawn paw point: jointed legs carry it on the knee, which the swing may bend. */
  private pawWorld(foot: (typeof this.feet)[number], out: Vector3): Vector3 {
    if (foot.ankle && foot.pawAnkle) return foot.ankle.localToWorld(out.copy(foot.pawAnkle));
    return foot.jointed && foot.turning && foot.knee && foot.pawKnee
      ? foot.knee.localToWorld(out.copy(foot.pawKnee))
      : out.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld);
  }
  /** Turn a node so its world-space direction `from` points along `to` (about its own origin). */
  private rotateWorld(node: Object3D, from: Vector3, to: Vector3): void {
    if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
    const world = this.turn.setFromUnitVectors(from.normalize(), to.normalize()),
      parent = node.parent!.getWorldQuaternion(this.parentTurn);
    node.quaternion.premultiply(world.premultiply(parent.clone().invert()).multiply(parent));
    node.updateWorldMatrix(false, true);
  }
  private readonly target = new Vector3();
  private readonly hip = new Vector3();
  private readonly joint = new Vector3();
  private readonly paw = new Vector3();
  private readonly axis = new Vector3();
  private readonly bend = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly parentTurn = new Quaternion();
  private readonly turn = new Quaternion();
  reset(): void {
    for (const foot of this.feet) {
      foot.phase = -1;
      foot.release.set(0, 0, 0);
      foot.held = false;
      foot.last = null;
      foot.orientation = null;
    }
  }
  /** Jointed (straight-legged) dogs hold a paw for a shorter part of the stride: their hip stands a full leg high, so a
   * paw planted further away than the attached leg reaches would drag. */
  stance(stride: number): number {
    return Math.min(
      0.45,
      (Math.min(...this.feet.map(f => f.reach)) * (this.feet.some(f => f.jointed) ? 0.5 : 0.75)) / Math.max(0.001, stride),
    );
  }
  update(phase: number, stride: number, clip: string, dt = 1 / 60): void {
    const offsets = clip === 'corgi-walk' ? [0, 0.5, 0.75, 0.25] : clip === 'corgi-gallop' ? [0, 0.1, 0.5, 0.6] : [0, 0.5, 0.5, 0];
    const support = this.corgi ? supportTime(clip, stride) : this.stance(stride);
    // Short legs need time to clear the ground before the body outruns the planted paw.
    const stance = this.companionScale ? Math.min(support, 0.16 * this.companionScale / Math.max(0.001, stride)) : support;
    this.root.updateWorldMatrix(true, true);
    this.root.getWorldPosition(this.origin);
    this.forward.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(this.turn));
    const landing = (foot: (typeof this.feet)[number], out: Vector3) =>
      this.root
        .localToWorld(out.copy(foot.neutral))
        .addScaledVector(this.forward, (stride * stance) / 2)
        .setY(this.origin.y + foot.sole);
    const switched = clip !== this.clip;
    this.clip = clip;
    // Lower the pelvis before solving planted ankles if the neutral, nearly
    // straight chain cannot reach the floor at this stride's horizontal offset.
    // Solving afterward would move an already planted paw with the pelvis.
    const supportDrop = this.measureSupportDrop(phase, offsets, stance, switched, landing);
    this.lowerPelvis(supportDrop, dt);
    for (const [index, foot] of this.feet.entries()) {
      const p = (phase + offsets[index]) % 1,
        sole = this.origin.y + foot.sole;
      this.replant(foot, p, stance, sole, switched, landing);
      if (foot.ankle) this.stepAnkle(foot, p, stance, sole, dt, landing);
      else this.stepRigid(foot, p, stance, sole, dt);
    }
  }
  /** Lower the pelvis before solving planted ankles if the neutral, nearly
   * straight chain cannot reach the floor at this stride's horizontal offset.
   * Solving afterward would move an already planted paw with the pelvis. */
  private measureSupportDrop(
    phase: number,
    offsets: number[],
    stance: number,
    switched: boolean,
    landing: (foot: Foot, out: Vector3) => Vector3,
  ): number {
    let supportDrop = 0;
    for (const [index, foot] of this.feet.entries()) {
      const p = (phase + offsets[index]) % 1;
      if (!foot.ankle || !foot.pawAnkle || !foot.bindAnkle || !foot.chainLength || p > stance) continue;
      const target =
        foot.phase < 0 || p < foot.phase || (this.liveSkin && switched)
          ? this.liveSkin
            ? landing(foot, new Vector3())
            : this.pawWorld(foot, new Vector3())
          : foot.planted.clone();
      target.y = this.origin.y + foot.sole;
      if (this.street) {
        const height = this.street(target.x, target.z);
        if (height !== null && Math.abs(height - target.y) < 0.2) target.y = height;
      }
      const orientation = this.root.getWorldQuaternion(new Quaternion()).multiply(foot.bindAnkle);
      target.sub(foot.pawAnkle.clone().multiply(foot.ankle.getWorldScale(new Vector3())).applyQuaternion(orientation));
      const hip = foot.leg.getWorldPosition(new Vector3());
      let horizontal = Math.hypot(target.x - hip.x, target.z - hip.z);
      let vertical = Math.sqrt(Math.max(0, (foot.chainLength * 0.999) ** 2 - horizontal ** 2));
      if (this.liveSkin && !this.corgi && hip.y - target.y - vertical > 0.08) {
        // A sharp turn can leave the old support point beyond the attached leg's reach.
        // Step to the new stance rather than burying the pelvis to keep that old point.
        foot.from.copy(foot.last ?? foot.planted);
        landing(foot, foot.planted);
        foot.step = 0;
        target.copy(foot.planted).sub(foot.pawAnkle.clone().multiply(foot.ankle.getWorldScale(new Vector3())).applyQuaternion(orientation));
        horizontal = Math.hypot(target.x - hip.x, target.z - hip.z);
        vertical = Math.sqrt(Math.max(0, (foot.chainLength * 0.999) ** 2 - horizontal ** 2));
      }
      supportDrop = Math.max(supportDrop, hip.y - target.y - vertical);
    }
    return supportDrop;
  }
  private lowerPelvis(supportDrop: number, dt: number): void {
    const pelvis = this.pelvis;
    if (this.liveSkin) {
      // Unreachable support becomes a catch-up step, not a body-length drop.
      // Ease across stance boundaries rather than removing support in one frame.
      // Keep a small bend through suspension so the next paw can reach its mark.
      const target = Math.max(0.035 * this.companionScale, Math.min(0.08 * (this.companionScale || 1), supportDrop));
      this.supportOffset += Math.max(-dt * 0.5, Math.min(dt * 0.5, target - this.supportOffset));
      supportDrop = this.supportOffset;
    }
    this.pelvisDrop = pelvis && supportDrop > 1e-4 ? supportDrop / pelvis.parent!.getWorldScale(new Vector3()).y : 0;
    if (pelvis && this.pelvisDrop) {
      const before = pelvis.position.y;
      pelvis.position.y = Math.min(before, this.pelvisHeight - this.pelvisDrop);
      this.pelvisDrop = before - pelvis.position.y;
      pelvis.updateWorldMatrix(false, true);
    }
  }
  /** Resume from the drawn paw after a gait change or a standing hold; plant fresh at touchdown; begin swing at lift-off. */
  private replant(
    foot: Foot,
    p: number,
    stance: number,
    sole: number,
    switched: boolean,
    landing: (foot: Foot, out: Vector3) => Vector3,
  ): void {
    // A gait change (walk/trot/gallop use different foot offsets) or leaving a standing hold must not re-plant a
    // paw where the new clip happens to put it (a 20-45 cm one-frame jump): continue from where the paw is drawn,
    // planted there if this paw is in stance, otherwise fading out of its last correction from here.
    const resume = foot.last !== null && (foot.held || (switched && foot.phase >= 0));
    foot.held = false;
    const fresh = !resume && (foot.phase < 0 || p < foot.phase);
    if (resume) {
      foot.planted.copy(foot.last!).setY(sole);
      foot.fadeStart = Math.max(stance, p);
      foot.step = -1;
      if (this.liveSkin && p <= stance) {
        foot.from.copy(foot.last!).setY(sole);
        landing(foot, foot.planted);
        if (!this.corgi || this.companionScale) foot.step = 0;
      }
    }
    if (fresh) {
      (this.liveSkin
        ? landing(foot, foot.planted)
        : foot.ankle
          ? this.pawWorld(foot, foot.planted)
          : foot.planted.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld)
      ).setY(sole);
      foot.fadeStart = stance;
      foot.step = -1;
      // Touchdown away from where a grounded paw is drawn (after a gait change): a short lifted catch-up step.
      if ((!this.corgi || this.companionScale) && foot.last && foot.last.y < sole + 0.015 && Math.hypot(foot.last.x - foot.planted.x, foot.last.z - foot.planted.z) > 0.03) {
        foot.from.copy(foot.last).setY(sole);
        foot.step = 0;
      }
    }
    if (this.liveSkin && foot.last && p > stance && foot.phase >= 0 && foot.phase <= stance) {
      // A catch-up step may still be between its endpoints at lift-off.
      // Begin swing at the last drawn paw rather than jumping to its target.
      foot.planted.copy(foot.last);
      foot.fadeStart = stance;
    }
  }
  /** A welded body has independently posed knees and ankles: solve the ankle to the world target directly. */
  private stepAnkle(foot: Foot, p: number, stance: number, sole: number, dt: number, landing: (foot: Foot, out: Vector3) => Vector3): void {
    if (!foot.orientation || p > stance || foot.step >= 0)
      foot.orientation = this.root.getWorldQuaternion(new Quaternion()).multiply(foot.bindAnkle!);
    // A welded body has independently posed knees and ankles. Use world
    // targets directly; translating an entire rigid leg loses swing lift.
    const world = this.point;
    if (p <= stance) {
      world.copy(foot.planted);
      if (this.street) world.y = sole;
      if (foot.step >= 0) {
        foot.step = Math.min(1, foot.step + dt / catchUpTime);
        world.lerpVectors(foot.from, foot.planted, smooth(foot.step));
        world.y = sole + arc(foot.step);
        if (foot.step >= 1) foot.step = -1;
      }
    } else {
      foot.step = -1;
      const raw = this.liveSkin ? landing(foot, this.spot) : this.pawWorld(foot, this.spot),
        swing = (p - stance) / Math.max(0.001, 1 - stance);
      const progress = this.liveSkin ? (p - foot.fadeStart) / Math.max(0.001, 1 - foot.fadeStart) : (p - stance) / 0.15;
      world.lerpVectors(foot.planted, raw, smooth(Math.max(0, Math.min(1, progress))));
      const lift = this.corgi ? pawLift(this.clip, swing) : swingLift * Math.min(1, Math.max(0.4, swing / 0.1));
      world.y = sole + (this.companionScale ? Math.max(0.019, this.companionScale * Math.sqrt(Math.max(0, lift * pawLift(this.clip, 0.5)))) : lift);
    }
    this.placeAnkle(foot, world, sole);
    foot.phase = p;
    this.pawWorld(foot, (foot.last ??= new Vector3()));
  }
  /** Rigid legs: a positional pin during support that fades in swing, with swing clearance above the floor. */
  private stepRigid(foot: Foot, p: number, stance: number, sole: number, dt: number): void {
    if (p <= stance) {
      const world = this.point.copy(foot.planted);
      if (foot.step >= 0) {
        foot.step = Math.min(1, foot.step + dt / catchUpTime);
        world.lerpVectors(foot.from, foot.planted, smooth(foot.step));
        world.y = sole + arc(foot.step);
        if (foot.step >= 1) foot.step = -1;
      }
      const target = foot.leg.parent!.worldToLocal(world);
      foot.correction
        .copy(target)
        .sub(this.offset.copy(foot.paw).multiply(foot.leg.scale).applyQuaternion(foot.leg.quaternion))
        .sub(foot.leg.position);
      foot.release.copy(foot.correction);
    } else {
      foot.step = -1;
      const fade = Math.max(0, 1 - (p - Math.max(stance, foot.fadeStart)) / 0.15);
      foot.correction.copy(foot.release).multiplyScalar(fade * fade * (3 - 2 * fade));
    }
    foot.leg.position.add(foot.correction);
    foot.leg.updateWorldMatrix(false, true);
    foot.phase = p;
    // Swing clearance: a rigid leg passing under the body in its swing reaches the floor (the authored trot/walk
    // brushed the floor for ~4 frames there, dragging the paw 25-40 cm per step at body speed, QA "paw slide").
    // Keep the swinging paw above the floor, ramping in after lift-off and out before touchdown; in stance the
    // floor itself is the limit (the authored gallop can dip a paw under it).
    // Keep swing clearance until touchdown; lowering early drags the drawn toe.
    const swing = p > stance ? (p - stance) / Math.max(0.001, 1 - stance) : 0;
    const clearance = swing > 0 ? swingLift * Math.min(1, Math.max(0.4, swing / 0.1)) : 0;
    // Rotation changes which sole vertex is lowest. The bind-pose centre can
    // stay above the floor while the drawn toe penetrates it by several cm.
    const bottom = foot.ankle
      ? this.point.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld).y
      : this.lowest(foot.vertices, foot.leg.matrixWorld);
    this.point.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld);
    const dip = this.origin.y + foot.sole + clearance - Math.min(bottom, this.point.y);
    if (dip > 0) {
      const parent = foot.leg.parent!,
        low = parent.worldToLocal(this.point.clone()),
        high = parent.worldToLocal(this.point.clone().setY(this.point.y + dip));
      high.sub(low);
      foot.leg.position.add(high);
      foot.correction.add(high);
      foot.leg.updateWorldMatrix(false, true);
    }
    this.swing(foot, sole);
    this.pawWorld(foot, (foot.last ??= new Vector3()));
  }
  /** Standing clips (idle, sit, warnings) after the mixer: a paw stays where it stands on the floor while the body
   * moves over it (stop, creep, turning on the spot, the warning shifts), instead of following the root and skating.
   * Once its authored spot is more than 6 cm away it takes a short lifted step there, diagonal pairs at a time, so a
   * stop from a gait settles into the stance in steps rather than a one-frame jump. Authored lifts (bark) still lift. */
  hold(dt: number, grounded = false, scratch = false, raises = false): void {
    if (this.liveSkin && this.supportOffset > 0) {
      this.supportOffset = Math.max(0, this.supportOffset - dt * 0.5);
      const pelvis = this.pelvis;
      this.pelvisDrop = pelvis ? this.supportOffset / pelvis.parent!.getWorldScale(new Vector3()).y : 0;
      if (pelvis) {
        const before = pelvis.position.y;
        pelvis.position.y = Math.min(before, this.pelvisHeight - this.pelvisDrop);
        this.pelvisDrop = before - pelvis.position.y;
        pelvis.updateWorldMatrix(false, true);
      }
    }
    this.root.updateWorldMatrix(true, true);
    this.root.getWorldPosition(this.origin);
    const floor = this.origin.y,
      partner = [3, 2, 1, 0];
    for (const [index, foot] of this.feet.entries()) {
      if (scratch && foot.leg.name === 'legBR') {
        foot.held = false;
        foot.last = null;
        continue;
      }
      // A wading bird draws one foot up on purpose; it is held again where it comes down.
      if (raises && foot.ankle && foot.ankleSoles?.length && this.lowest(foot.ankleSoles, foot.ankle.matrixWorld) > floor + raisedAt) {
        foot.held = false;
        foot.last = null;
        foot.orientation = null;
        continue;
      }
      const spot = this.pawWorld(foot, this.spot),
        lifted = spot.y,
        sole = floor + foot.sole;
      spot.y = sole;
      // The spawn capsule settles vertically before standing still. Keep the
      // horizontal anchor, but follow its floor rather than the spawn height.
      foot.planted.y = sole;
      foot.from.y = sole;
      if (!foot.held) {
        foot.held = true;
        foot.step = -1;
        foot.planted.copy(foot.last && foot.last.distanceTo(spot) < 1 ? foot.last : spot).setY(sole);
      }
      const away = Math.hypot(spot.x - foot.planted.x, spot.z - foot.planted.z);
      if (away > 1) {
        foot.planted.copy(spot);
        foot.step = -1;
      } else if (foot.step < 0 && away > stepAt * (this.companionScale || 1) && this.feet.every((other, i) => other.step < 0 || i === partner[index])) {
        foot.step = 0;
        foot.from.copy(foot.planted);
      }
      const desired = this.point;
      if (foot.step >= 0) {
        foot.step = Math.min(1, foot.step + dt / (stepTime * (this.companionScale || 1)));
        desired.lerpVectors(foot.from, spot, smooth(foot.step));
        desired.y = sole + arc(foot.step);
        if (foot.step >= 1) {
          foot.planted.copy(spot);
          foot.step = -1;
        }
      } else desired.copy(foot.planted);
      if (grounded) {
        // A folded rear paw has a different lowest vertex from the bind pose.
        // Ground the drawn sole, retaining clearance during a settling step.
        const bottom =
          foot.ankle && foot.ankleSoles?.length
            ? this.lowest(foot.ankleSoles, foot.ankle.matrixWorld)
            : this.lowest(foot.vertices, foot.leg.matrixWorld);
        desired.y = lifted + floor - bottom + Math.max(0, desired.y - sole);
      } else desired.y = Math.max(desired.y, lifted);
      if (foot.ankle) {
        if (!foot.orientation || foot.step >= 0)
          foot.orientation = this.root.getWorldQuaternion(new Quaternion()).multiply(foot.bindAnkle!);
        this.placeAnkle(foot, desired, sole);
        this.pawWorld(foot, (foot.last ??= new Vector3()));
        continue;
      }
      const target = foot.leg.parent!.worldToLocal(desired);
      foot.correction
        .copy(target)
        .sub(this.offset.copy(foot.paw).multiply(foot.leg.scale).applyQuaternion(foot.leg.quaternion))
        .sub(foot.leg.position);
      foot.release.copy(foot.correction);
      foot.leg.position.add(foot.correction);
      foot.leg.updateWorldMatrix(false, true);
      if (!grounded) {
        const bottom = foot.ankle
          ? this.paw.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld).y
          : this.lowest(foot.vertices, foot.leg.matrixWorld);
        const dip = sole + (foot.step >= 0 ? arc(foot.step) : 0) - bottom;
        if (dip > 0) {
          const parent = foot.leg.parent!,
            low = parent.worldToLocal(this.point.copy(foot.paw).applyMatrix4(foot.leg.matrixWorld).clone());
          const high = parent.worldToLocal(this.point.clone().setY(this.point.y + dip)).sub(low);
          foot.leg.position.add(high);
          foot.correction.add(high);
          foot.leg.updateWorldMatrix(false, true);
        }
      }
      this.swing(foot, sole);
      this.pawWorld(foot, (foot.last ??= new Vector3()));
    }
  }
  points(): number[][] {
    this.root.updateWorldMatrix(true, true);
    return this.feet.map(f => this.pawWorld(f, this.point).toArray());
  }
}
