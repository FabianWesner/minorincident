import { Quaternion, Vector3 } from 'three';
import type { CharacterRig } from './rig';
import { LimbIK } from './LimbIK';

/** World-space heel plants for the pilot. The actual travelled distance advances
 * phase; planted feet survive speed blends and the cadence cap without sliding. */
export class GroundContacts {
  private readonly feet;
  private readonly origin = new Vector3();
  private readonly forward = new Vector3();
  private readonly pole = new Vector3();
  private readonly lateral = new Vector3();
  private readonly frame = new Quaternion();
  private readonly scale = new Vector3();
  private readonly joint = new Vector3();
  private readonly sole: number;
  private lowering = 0;
  constructor(
    private readonly rig: CharacterRig,
    neutralFeet = false,
    ownAnkles = false,
  ) {
    rig.root.updateWorldMatrix(true, true);
    rig.root.getWorldPosition(this.origin);
    const scale = rig.root.getWorldScale(this.scale).y;
    this.sole = (rig.footL.getWorldPosition(this.joint).y - this.origin.y) / scale;
    this.feet = (['L', 'R'] as const).map(side => ({
      ik: new LimbIK(rig[`leg${side}`], rig[`shin${side}`], rig[`foot${side}`]),
      reach: (rig[`shin${side}`].position.length() + rig[`foot${side}`].position.length()) * 0.995,
      x: neutralFeet ? (rig[`foot${side}`].getWorldPosition(this.joint).x - this.origin.x) / scale : 0,
      z: (rig[`foot${side}`].getWorldPosition(this.joint).z - this.origin.z) / scale,
      /** Rest height of this ankle over the left one, for rigs whose ankles differ. */
      rise: ownAnkles ? (rig[`foot${side}`].getWorldPosition(this.joint).y - this.origin.y) / scale - this.sole : 0,
      target: new Vector3(),
      planted: new Vector3(),
      start: new Vector3(),
      phase: -1,
      landing: new Vector3(),
      landed: false,
      swinging: false,
      rotation: new Quaternion(),
      release: -1,
      inherited: false,
    }));
  }
  reset(): void {
    for (const foot of this.feet) foot.phase = -1;
  }
  contact(index: number): { target: Vector3; yaw: number } | undefined {
    const foot = this.feet[index];
    if (foot.phase < 0) return undefined;
    this.forward.set(1, 0, 0).applyQuaternion(foot.rotation);
    return { target: foot.target, yaw: Math.atan2(-this.forward.z, this.forward.x) };
  }
  /** Keep the last world contacts when a figure leaves the near footwork band. */
  inherit(phase: number, contacts: { target: Vector3; yaw: number }[]): void {
    for (const [i, foot] of this.feet.entries()) {
      foot.phase = (phase + i * 0.5) % 1;
      foot.planted.copy(contacts[i].target);
      foot.target.copy(foot.planted);
      foot.start.copy(foot.planted);
      foot.rotation.setFromAxisAngle(new Vector3(0, 1, 0), contacts[i].yaw);
      foot.release = -1;
      foot.landed = false;
      foot.swinging = false;
      foot.inherited = true;
    }
  }
  /** Mixer bindings skip unchanged values. Undo our last offset before it runs. */
  restore(): void {
    this.rig.hip.position.y += this.lowering;
    this.lowering = 0;
  }
  update(
    phase: number,
    stride: number,
    run: number,
    weight: number,
    support?: number,
    worldReady = false,
    style?: { maxLift?: number; pelvisHeight?: number },
  ): void {
    const rig = this.rig;
    if (!worldReady) rig.root.updateWorldMatrix(true, true);
    rig.root.matrixWorld.decompose(this.origin, this.frame, this.scale);
    this.forward.set(1, 0, 0).applyQuaternion(this.frame);
    this.forward.y = 0;
    this.forward.normalize();
    const stance = support ?? 0.55 - 0.31 * run,
      lift = Math.min(Math.max(0.04, (0.06 + 0.055 * run) * this.scale.y), style?.maxLift ?? Infinity);
    for (const [index, foot] of this.feet.entries()) {
      const p = (phase + index * 0.5) % 1;
      // A detailed contact can transfer midway through the cheap solver's
      // swing. Start that swing at the inherited plant, not halfway to its
      // predicted landing point in the first frame.
      if (foot.inherited) {
        foot.release = p > stance ? p : -1;
        foot.inherited = false;
      }
      this.lateral.set(0, 0, foot.z * this.scale.y).applyQuaternion(this.frame);
      if (foot.phase < 0 || p < foot.phase) {
        // Admission and touchdown keep the drawn contact, rather than jumping to a theoretical stride plant.
        if (foot.phase < 0) {
          foot.planted.setFromMatrixPosition(foot.ik.end.matrixWorld);
          foot.rotation.copy(this.frame);
        } else foot.planted.copy(foot.target);
        foot.planted.y = this.origin.y + this.sole * this.scale.y;
        foot.landed = false;
        foot.swinging = false;
        foot.release = -1;
      }
      // A reversal releases the old support in a lifted step instead of rotating a planted shoe with the body.
      if (p <= stance && foot.release < 0 && foot.rotation.angleTo(this.frame) > 0.2) foot.release = p;
      // A shove can consume the remaining stance reach before the gait phase
      // reaches toe-off. Release early while there is still room to lift.
      this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
      if (
        stride > 0 &&
        p <= stance &&
        foot.release < 0 &&
        Math.hypot(this.joint.x - foot.planted.x, this.joint.z - foot.planted.z) > foot.reach * this.scale.y * 0.65
      )
        foot.release = p;
      const support = foot.release < 0 ? stance : foot.release;
      if (p <= support) {
        foot.swinging = false;
        foot.planted.y = this.origin.y + this.sole * this.scale.y;
        foot.target.copy(foot.planted);
      } else {
        // Cadence changes can shorten stance past the previous phase.
        // Remember the support state so the first swing still starts at its last plant.
        if (!foot.swinging) foot.start.copy(foot.planted);
        foot.swinging = true;
        const u = (p - support) / (1 - support);
        // Move only while the sole clears the 1.2 cm contact band. The old low sin² arc dragged the shoe at both ends.
        const travel = Math.max(0, Math.min(1, (u - 0.18) / 0.64)),
          ease = travel * travel * (3 - 2 * travel);
        // Predicted next heel strike: where the actor will be at the end of swing.
        if (!foot.landed)
          foot.landing
            .copy(this.origin)
            .add(this.lateral)
            .addScaledVector(this.forward, foot.x * this.scale.y + stride * (1 - p + stance / 2));
        if (u >= 0.82) foot.landed = true;
        foot.target.copy(foot.landing);
        foot.target.y = this.origin.y + this.sole * this.scale.y;
        foot.target.lerp(foot.start, 1 - ease);
        foot.target.y += Math.sin(Math.PI * u) ** 2 * lift;
      }
      foot.phase = p;
    }
    this.lowerPelvis(weight, style);
    this.pole.copy(this.forward);
    for (const foot of this.feet) {
      const support = foot.release < 0 ? stance : foot.release;
      // An abrupt resolved push may still outrun the planned swing. Recover
      // above the floor rather than letting IK clamp a grounded, travelling shoe.
      this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
      const reach = (foot.ik.middle.position.length() + foot.ik.end.position.length()) * this.scale.y * 0.99;
      if (this.joint.distanceTo(foot.target) > reach) {
        foot.target.y = Math.max(foot.target.y, this.origin.y + this.sole * this.scale.y + 0.04 * this.scale.y);
        const dx = foot.target.x - this.joint.x,
          dz = foot.target.z - this.joint.z;
        const horizontal = Math.hypot(dx, dz),
          allowed = Math.sqrt(Math.max(0, reach * reach - (foot.target.y - this.joint.y) ** 2));
        if (horizontal > allowed) {
          foot.target.x = this.joint.x + (dx * allowed) / horizontal;
          foot.target.z = this.joint.z + (dz * allowed) / horizontal;
        }
      }
      // Turn only during the lifted travel window. Once the landing point is latched,
      // retain its heading through touchdown and the following stance, even while the body turns.
      if (foot.phase > support && !foot.landed)
        foot.rotation.slerp(this.frame, Math.max(0, Math.min(1, ((foot.phase - support) / (1 - support) - 0.18) / 0.5)));
      this.joint.copy(foot.target).y += foot.rise * this.scale.y;
      foot.ik.solve(this.joint, this.pole, foot.rotation, weight, true);
    }
  }
  /** Bend support knees enough to reach long, low-cadence strides. Restore comes
   * from the mixer each frame, so this correction cannot accumulate. */
  private lowerPelvis(weight: number, style: { maxLift?: number; pelvisHeight?: number } | undefined): void {
    const rig = this.rig;
    let lowering = 0,
      minimumRaise = -Infinity;
    for (const foot of this.feet) {
      this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
      const dx = foot.target.x - this.joint.x,
        dz = foot.target.z - this.joint.z,
        reach = foot.reach * this.scale.y;
      const height = Math.sqrt(Math.max(0.01, reach * reach - dx * dx - dz * dz));
      lowering = Math.max(lowering, this.joint.y - foot.target.y - height);
      // Retargeted body clips can have unequal loaded leg segments. Keep the
      // pelvis outside their inner reach sphere, just like detailed footwork.
      const a = foot.ik.middle.position.length() * this.scale.y,
        b = foot.ik.end.position.length() * this.scale.y;
      const inner = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos((5 * Math.PI) / 6));
      minimumRaise = Math.max(minimumRaise, foot.target.y + Math.sqrt(Math.max(0, inner * inner - dx * dx - dz * dz)) - this.joint.y);
    }
    this.lowering = style?.pelvisHeight === undefined ? Math.min(0.15, lowering / this.scale.y, -minimumRaise / this.scale.y) * weight : 0;
    // The caller refreshed the rig above. Only lowering changes its parent matrices.
    if (this.lowering !== 0) {
      rig.hip.position.y -= this.lowering;
      rig.hip.updateMatrixWorld(true);
    }
  }
}
