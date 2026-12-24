import { Quaternion, Vector3, type Group, type Object3D } from 'three';
import type { AssetViewTraits } from '../../assets/viewTraits';
import type { AnimalPose } from './AnimalMoves';
import type { CrowdLayers } from './crowdLayers';
import { heavyShoulders, type HeavyJoints } from './heavyJoints';
import { heavyPose } from './heavyPose';
import { roarRear } from './knuckleArms';
import { birdJoint, stand } from './motion/birdRig';
import { fallbackStrike, zombieStrike } from './motion/infectedReach';
import { ease } from './motion/pose';
import type { CharacterRig } from './rig';

const Z = new Vector3(0, 0, 1),
  X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0);
const fullRecoil = { trunk: 1, nod: 1 };

/** What a crowd figure does on top of its clip, before its feet are planted: hunch, blows, flinches, the shield, the broad bodies' own
 * poses and the animals' signature moves. Turns and shifts the joints of the batch's skeleton (`CrowdLocomotion`). */
export class CrowdPoseLayers {
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly wingAxis = new Vector3();
  private readonly restOf = (node: Object3D): Quaternion => this.rest[this.nodes.indexOf(node)].quaternion;
  constructor(
    private readonly frame: Group,
    private readonly rig: CharacterRig,
    private readonly nodes: readonly Object3D[],
    private readonly rest: readonly { position: Vector3; quaternion: Quaternion }[],
    private readonly animal: boolean,
    private readonly traits: AssetViewTraits | undefined,
    private readonly strikePose?: (rig: CharacterRig, phase: number) => void,
  ) {}
  /** Zombie moves and hunch as rotations/offsets in the hip parent's space (+x forward, +z lateral). */
  apply(layers: CrowdLayers, phase: number, heavy: HeavyJoints | undefined): void {
    const { hip, torso, head } = this.rig;
    if (!hip || !torso) return;
    // Acquire arm TRS only for special upper-body layers.
    if (layers.throwPose || layers.chestBeat || layers.shieldBreak || layers.heavyBody || layers.attack !== undefined)
      for (const node of [this.rig.armL, this.rig.armR, this.rig.foreArmL, this.rig.foreArmR, this.rig.handL, this.rig.handR]) {
        if (node && !node.matrixAutoUpdate) {
          node.matrix.decompose(node.position, node.quaternion, node.scale);
          node.matrixAutoUpdate = true;
        }
      }
    const parentScale =
      this.scale.setFromMatrixScale(hip.parent!.matrixWorld).y / this.scale.setFromMatrixScale(this.frame.matrixWorld).y || 1;
    const lean = layers.lean ?? 0,
      roll = layers.roll ?? 0,
      flinch = layers.flinch ?? 0,
      lunge = layers.lunge ?? 0,
      lurch = layers.lurch ?? 0;
    if (lean || roll) {
      // A blow is thrown from planted hips, so the hunch moves up into the chest for it: over a few samples, not from one to the next.
      const attack = layers.attack,
        chest = attack === undefined ? 0 : ease(0, 0.12, attack) * ease(1, 0.8, attack);
      for (const [joint, share] of [
        [torso, chest],
        [hip, 1 - chest],
      ] as const)
        if (share)
          joint.quaternion
            .premultiply(this.rotation.setFromAxisAngle(Z, -lean * share))
            .premultiply(this.rotation.setFromAxisAngle(X, roll * share));
    }
    if (lunge) {
      if (layers.attack === undefined) hip.position.x += lunge / parentScale;
      torso.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -Math.max(-0.6, Math.min(0.6, lunge * 1.6))));
    }
    if (lurch) {
      // Lurch: the torso throws its weight over each landing foot and pitches on the push-off.
      const swing = Math.sin(phase * Math.PI * 2),
        push = Math.abs(Math.cos(phase * Math.PI * 2));
      torso.quaternion
        .premultiply(this.rotation.setFromAxisAngle(X, swing * 0.16 * lurch))
        .premultiply(this.rotation.setFromAxisAngle(Z, -(0.1 + 0.1 * push) * lurch));
      head?.quaternion.premultiply(this.rotation.setFromAxisAngle(X, -swing * 0.1 * lurch));
    }
    if (layers.headYaw) head?.quaternion.premultiply(this.rotation.setFromAxisAngle(Y, layers.headYaw));
    if (layers.heavyGait || layers.heavyMove) {
      const home = this.rest[this.nodes.indexOf(this.rig.hip)].position;
      heavyPose(this.rig, this.restOf, home, layers, phase, parentScale);
    }
    if (layers.throwPose) {
      for (const arm of [this.rig.armL, this.rig.armR]) arm?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -layers.throwPose));
    }
    if (layers.attack !== undefined) {
      if (layers.technique) zombieStrike(this.rig, layers.attack, layers.technique, !!this.traits?.crawlStretch, this.traits?.headRoom && !this.traits.kneeCrawl ? 0.35 : undefined);
      else if (this.strikePose) this.strikePose(this.rig, layers.attack);
      else fallbackStrike(this.rig, layers.attack, layers.attackStyle ?? 0);
    }
    if (layers.chestBeat) this.chestBeatLayer(layers.chestBeat);
    if (layers.shieldBreak) {
      // Sweep the left-arm shield open, hold, then recover.
      const weight = layers.shieldBreak;
      this.rig.armL?.quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, -0.95 * weight))
        .premultiply(this.rotation.setFromAxisAngle(X, 0.55 * weight));
      this.rig.foreArmL?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -0.8 * weight));
      const back = layers.shieldRecoil ?? 0,
        load = layers.shieldLoad ?? 0;
      torso.quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, 0.62 * back - 0.4 * load))
        .premultiply(this.rotation.setFromAxisAngle(Y, 0.42 * back - 0.12 * load));
      head?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, 0.22 * load - 0.3 * back));
      hip.position.x += (0.1 * load - 0.13 * back) / parentScale;
      hip.position.y -= (0.04 * back + 0.13 * load) / parentScale;
    }
    if (layers.animal) this.animalLayer(layers.animal, parentScale);
    const rear = layers.knuckle ? roarRear(layers.knuckle) : 0;
    if (rear) {
      torso.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, rear));
      head?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -rear * 0.72));
    }
    if (flinch) this.flinchLayer(layers, flinch, parentScale);
    if (heavy && heavy.laid === undefined) heavyShoulders(this.rig, this.restOf);
  }
  private chestBeatLayer(t: number): void {
    const weight = Math.min(1, t * 6);
    for (const [arm, forearm, side] of [
      [this.rig.armL, this.rig.foreArmL, 1],
      [this.rig.armR, this.rig.foreArmR, -1],
    ] as const) {
      const beat = Math.sin(t * Math.PI * 8 + (side > 0 ? 0 : Math.PI));
      arm?.quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, -0.6 * weight))
        .premultiply(this.rotation.setFromAxisAngle(X, side * 0.7 * weight));
      forearm?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, (-1.2 + beat * 0.25) * weight));
    }
  }
  /** Recoil away from the hit: chest and head snap back along the hit, hips give a little. */
  private flinchLayer(layers: CrowdLayers, flinch: number, parentScale: number): void {
    const { hip, torso, head } = this.rig;
    const x = layers.hitX ?? -1,
      z = layers.hitZ ?? 0;
    const { trunk: share, nod } = this.traits?.recoil ?? fullRecoil;
    const trunk = this.animal ? ((this.rig as unknown as Record<string, Object3D>).body ?? torso) : torso;
    trunk.quaternion
      .premultiply(this.rotation.setFromAxisAngle(Z, -x * (this.animal ? 0.85 * share : 0.42) * flinch))
      .premultiply(this.rotation.setFromAxisAngle(X, z * (this.animal ? 0.45 * share : 0.32) * flinch));
    head?.quaternion
      .premultiply(this.rotation.setFromAxisAngle(Z, -x * 0.3 * nod * flinch))
      .premultiply(this.rotation.setFromAxisAngle(X, z * 0.25 * nod * flinch));
    hip.position.x += (x * 0.04 * nod * flinch) / parentScale;
    hip.position.z += (z * 0.04 * nod * flinch) / parentScale;
  }
  /** Bird in or out of flight: the pose takes the body, neck and legs over from the clip, opens the wings and beats them. */
  private flightLayer(a: AnimalPose): void {
    const own = a.own ?? 1,
      reach = Math.max(0, a.hind),
      // Trailing feet droop; feet that reach for the ground come in level with it.
      level = Math.max(0, Math.min(1, (a.hind + 0.6) / 0.6)),
      // Hock fold that shortens the leg by the crouch, about twice 0.39 m of thigh and shank.
      fold = Math.acos(1 - Math.min(0.5, a.crouch / 0.78));
    const pose = { ...stand, pitch: a.pitch, neck: a.head - 0.1, head: 0.08 - 0.6 * a.head, tail: 0.1 - 0.3 * a.pitch };
    for (const side of ['L', 'R'] as const) {
      pose[`open${side}`] = 0.72;
      pose[`wrist${side}`] = 0.12 - 0.1 * a.flap - 0.75 * (a.furl ?? 0);
      pose[`lift${side}`] = a.flap + 0.1;
      pose[`sweep${side}`] = -0.85;
      const thigh = a.hind - reach * 1.4 - fold - a.pitch * level,
        knee = 0.08 * (1 - level) + reach * 1.5 + 2 * fold;
      pose[`thigh${side}`] = thigh;
      pose[`knee${side}`] = knee;
      pose[`foot${side}`] = -0.9 * (1 - level) - (a.pitch + thigh + knee) * level;
    }
    const { hip } = this.rig;
    if (hip) hip.position.lerp(this.rest[this.nodes.indexOf(hip)].position, own);
    for (const node of this.nodes) {
      const wing = /^(arm|wing|foreArm)[LR]$/.test(node.name);
      if (!wing && !/^(hip|torso|neck|head|tail|leg|shin|foot)[LR]?$/.test(node.name)) continue;
      const side = node.name.endsWith('L') ? 'L' : 'R',
        fore = this.rig[`foreArm${side}`],
        hand = this.rig[`hand${side}`];
      if (fore && hand) this.wingAxis.copy(fore.position).add(hand.position).normalize();
      node.quaternion.slerp(birdJoint(node.name, pose, this.wingAxis), wing ? a.wing : own);
    }
  }
  /** Species pose for the animal moves. Joints are rotated in their parent's space; planted paws re-solve the legs. */
  private animalLayer(a: AnimalPose, parentScale: number): void {
    const rig = this.rig as unknown as Record<string, Object3D | undefined>,
      { hip, torso } = this.rig;
    if (!hip || !torso) return;
    const turn = (node: Object3D | undefined, axis: Vector3, angle: number) => {
      if (node && angle) node.quaternion.premultiply(this.rotation.setFromAxisAngle(axis, angle));
    };
    const flight = a.wing > 0 || !!a.own;
    if (flight) this.flightLayer(a);
    if (a.crouch) hip.position.y -= a.crouch / parentScale;
    if (flight) return;
    turn(hip, Z, a.pitch);
    turn(torso, X, a.roll);
    if (a.twist) {
      turn(hip, Y, 0.3 * a.twist);
      turn(torso, Y, 0.7 * a.twist);
      turn(rig.neck ?? rig.head, Y, -0.6 * a.twist);
    }
    if (a.brace) {
      turn(rig.legL, Z, 0.45 * a.brace);
      turn(rig.shinL, Z, -0.3 * a.brace);
      turn(rig.footL, Z, -0.15 * a.brace);
      turn(rig.legR, Z, -0.25 * a.brace);
      turn(rig.footR, Z, 0.25 * a.brace);
    }
    if (a.knees)
      for (const side of ['L', 'R'] as const) {
        turn(rig[`arm${side}`], Z, a.knees);
        turn(rig[`foreArm${side}`], Z, -2 * a.knees);
        turn(rig[`hand${side}`], Z, a.knees);
      }
    turn(rig.neck ?? rig.head, Z, a.head);
    turn(rig.jaw, Z, -a.jaw * 0.55);
    turn(rig.trunk, Z, a.trunk);
    turn(rig.trunkTip, Z, a.tip);
    turn(rig.neck, Y, a.turn);
    turn(rig.trunk, Y, a.sweep * 0.6);
    turn(rig.trunkTip, Y, a.sweep * 0.5);
    turn(rig.earL, Y, -a.ears * 0.35);
    turn(rig.earR, Y, a.ears * 0.35);
    for (const side of ['L', 'R'] as const) {
      const arm = rig[`arm${side}`],
        fore = rig[`foreArm${side}`],
        leg = rig[`leg${side}`],
        shin = rig[`shin${side}`];
      turn(arm, Z, (side === 'L' ? (a.swipe ?? 0) * 1.45 : 0) + a.front + (side === 'L' ? a.stamp * 0.75 : 0) + a.armsUp * 2.5);
      turn(fore, Z, (side === 'L' ? (a.swipe ?? 0) * -0.35 : 0) - a.front * 0.45 - (side === 'L' ? a.stamp * 1.1 : 0) - a.armsUp * 0.6);
      turn(leg, Z, a.hind);
      turn(shin, Z, -Math.max(0, a.hind) * 0.6);
    }
  }
}
