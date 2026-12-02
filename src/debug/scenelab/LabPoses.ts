/** Drawn actor joint, sole and bone measurements shared by Scene Lab frame samplers. */
import { Box3, Mesh, Object3D, Vector3, type SkinnedMesh } from 'three';
import type { Game } from '../../game/Game';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { type Bone, type TriangleSet, type Vec3 } from './geometry';
import { footYaw, unplantedClips } from './motion';
import { LabActor, SampleFrame, ActorPose } from './labTypes';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabPoses {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  /** The actor's drawn pose this frame: feet, joints, facing, LOD, visibility and clip, by kind. */
  actorPose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame): ActorPose {
    const pose: ActorPose = { feet: [], joints: null, forward: [1, 0, 0], lod: 'lod0', visible: false };
    if (actor.kind === 'courier') this.courierPose(actor, frame, pose);
    else if (actor.kind === 'corgi' || (actor.kind === 'animal' && !!e?.civilian?.pet)) this.petPose(actor, e, frame, pose);
    else this.figurePose(actor, e, frame, pose);
    return pose;
  }
  /** The courier's soles and joints from the character view, and her body/torso capsules for contact checks. */
  courierPose(actor: LabActor, frame: SampleFrame, pose: ActorPose): void {
    const { probes } = frame;
    const c = probes.character;
    pose.visible = !!c?.visible;
    const node = (name: Parameters<NonNullable<typeof c>['node']>[0]) => c?.node(name);
    const footL = node('footL'),
      footR = node('footR');
    if (c && footL && footR) {
      c.updateMatrixWorld(true);
      actor.sole ??= (footL.getWorldPosition(this.state.point).y - c.position.y) / footL.getWorldScale(new Vector3()).y;
      pose.feet = [footL, footR].map(f => {
        const heel = f.localToWorld(new Vector3(-0.05, -actor.sole!, 0)).toArray(),
          toe = f.localToWorld(new Vector3(0.085, -actor.sole!, 0)).toArray();
        return { heel, toe, yaw: footYaw(heel, toe) };
      });
      pose.joints = Object.fromEntries(
        (
          [
            'hip',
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
          ] as const
        ).map(n => [n, node(n)!.getWorldPosition(this.state.point).toArray()]),
      );
      pose.forward = [Math.cos(c.getState().yaw), 0, -Math.sin(c.getState().yaw)];
      pose.clipName = c.getState().clip;
      if (pose.visible && !(pose.clipName && unplantedClips.test(pose.clipName)))
        frame.courierBody = this.bones(
          pose.joints,
          pose.joints.armL.map((v, i) => (v + pose.joints!.armR[i]) / 2),
        );
      if (frame.courierBody)
        frame.courierTorso = frame.courierBody
          .filter(b => b.name === 'spine' || b.name === 'neck')
          .map(b => ({
            ...b,
            a: b.a.map((v, i) => v - pose.forward[i] * 0.08) as Vec3,
            b: b.b.map((v, i) => v - pose.forward[i] * 0.08) as Vec3,
            radius: b.name === 'spine' ? 0.18 : b.radius,
          }));
    }
  }
  /** The corgi's (or a pet's) paws and body capsules, limb gaps, tongue state and run lag behind the courier. */
  petPose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame, pose: ActorPose): void {
    const { probes } = frame;
    const root = probes.npcs?.heroRoot(actor.entity);
    pose.visible = !!root?.visible;
    pose.label = probes.npcs?.heroClip(actor.entity);
    if (root) {
      root.updateMatrixWorld(true);
      pose.feet = ['legFL', 'legFR', 'legBL', 'legBR'].flatMap(n => {
        const leg = root.getObjectByName(n);
        if (!leg) return [];
        const paw = this.paw(leg);
        pose.soleLowestY = Math.min(pose.soleLowestY ?? Infinity, this.pawSole(leg));
        return [{ heel: paw, toe: paw, yaw: 0 }];
      });
      // The loaded corgi's trunk and head capsules, including the muzzle; compare with the courier's legs too.
      const body = root.getObjectByName('body'),
        head = root.getObjectByName('head');
      if (pose.visible && body && head) {
        const at = (node: Object3D, x: number, y = 0) => node.localToWorld(new Vector3(x, y, 0)).toArray() as Vec3;
        frame.dogBodies.push([
          { name: 'body', a: at(body, -0.3), b: at(body, 0.25), radius: 0.25 },
          { name: 'head', a: at(head, 0.1, 0.06), b: at(head, 0.3, -0.01), radius: 0.24 },
        ]);
      }
      const limbGap = pose.visible ? (probes.npcs?.heroLimbGap(actor.entity) ?? null) : null;
      if (limbGap !== null) {
        const l = this.state.animalLimbs;
        l.samples++;
        if (limbGap > l.gapMaxCm) Object.assign(l, { gapMaxCm: +limbGap.toFixed(2), frame: this.state.frame, actor: actor.id });
      }
      const tongue = actor.kind === 'corgi' ? (probes.npcs?.heroTongue(actor.entity) ?? null) : null;
      if (tongue !== null && e && pose.visible) {
        // PO 10-19 tongue: retracted after 1.5 s of rest (once the after-run pant is over), out after 0.5 s of walking or running.
        const t = this.state.corgiTongue,
          dogSpeed = e.motion?.speed ?? 0;
        if (dogSpeed > 2.5) t.lastRun = this.state.frame;
        t.rest = dogSpeed < 0.2 ? t.rest + 1 : 0;
        t.moving = dogSpeed > 1 ? t.moving + 1 : 0;
        if (t.rest >= 90 && this.state.frame - t.lastRun > 330) {
          t.idleSamples++;
          if (tongue > 0.3) {
            t.idleOutFrames++;
            if (t.firstIdleOut < 0) t.firstIdleOut = this.state.frame;
          }
        }
        if (t.moving >= 30) {
          t.movingSamples++;
          if (tongue < 0.3) {
            t.movingInFrames++;
            if (t.firstMovingIn < 0) t.firstMovingIn = this.state.frame;
          }
        }
      }
      const player = this.world.entities.get(1),
        v = player?.survivor?.velocity,
        speed = Math.hypot(v?.x ?? 0, v?.z ?? 0);
      if (actor.kind === 'corgi' && e && player && speed > 2.5) {
        const lag = Math.max(0, ((player.transform.x - e.transform.x) * v!.x + (player.transform.z - e.transform.z) * v!.z) / speed);
        this.state.companion.runningSamples++;
        if (lag > this.state.companion.runLagMaxM) {
          this.state.companion.runLagMaxM = lag;
          this.state.companion.runLagFrame = this.state.frame;
        }
      }
    }
  }
  /** A crowd figure's drawn state, soles and joints (crows: every flock member's feet). */
  figurePose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame, pose: ActorPose): void {
    const { figures, submittedFigures } = frame;
    const f = figures.get(actor.entity);
    if (f) {
      pose.visible = f.drawn;
      pose.lod = f.lod ?? 'lod1';
      pose.clipName = f.clip;
      pose.joints = f.joints ?? null;
      pose.forward = f.forward ?? pose.forward;
      if (f.soles && f.soles.length >= 4)
        pose.feet = Array.from({ length: f.soles.length / 2 }, (_, i) => [f.soles![i * 2], f.soles![i * 2 + 1]]).map(([heel, toe]) => ({
          heel,
          toe,
          yaw: footYaw(heel, toe),
        }));
      if (e?.archetype === 'infected.crow')
        pose.feet = submittedFigures
          .filter(member => member.id === actor.entity)
          .flatMap(member => {
            const soles = member.soles;
            return soles?.length
              ? Array.from({ length: soles.length / 2 }, (_, i) => ({
                  heel: soles[i * 2],
                  toe: soles[i * 2 + 1],
                  yaw: footYaw(soles[i * 2], soles[i * 2 + 1]),
                }))
              : member.feet.map(point => ({ heel: point, toe: point, yaw: 0 }));
          });
    }
  }
  /** Fixed contact anchor used by the existing slide rule. Mesh depth is measured separately. A jointed leg's own paw
   * node (amb.dog pawFL...) carries the anchor: PawContacts may bend its knee. */
  paw(leg: Object3D): number[] {
    let paw = this.state.paws.get(leg);
    if (!paw) {
      let node: Object3D = leg;
      leg.traverse(n => {
        if (node === leg && n !== leg && /^paw/.test(n.name)) node = n;
      });
      const bounds = new Box3();
      node.traverse(n => {
        if (n instanceof Mesh) bounds.expandByObject(n);
      });
      if (bounds.isEmpty()) {
        let root: Object3D | null = leg;
        while (root && !root.userData.animalSoles) root = root.parent;
        const declared = root?.userData.animalSoles?.[node.name] as number[][] | undefined;
        if (declared) for (const point of declared) bounds.expandByPoint(node.localToWorld(new Vector3().fromArray(point)));
      }
      const p = bounds.getCenter(new Vector3());
      p.y = bounds.min.y;
      paw = { node, local: node.worldToLocal(p) };
      this.state.paws.set(leg, paw);
    }
    return paw.node.localToWorld(paw.local.clone()).toArray();
  }
  /** The lowest drawn vertex can differ from the contact anchor as the rigid leg rotates. */
  pawSole(leg: Object3D): number {
    const vertex = new Vector3();
    let bottom = Infinity;
    leg.traverse(n => {
      if (!(n instanceof Mesh)) return;
      const positions = n.geometry.attributes.position,
        indices = n.geometry.index;
      for (let i = 0; i < (indices?.count ?? positions.count); i++)
        bottom = Math.min(bottom, vertex.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(n.matrixWorld).y);
    });
    if (!Number.isFinite(bottom)) {
      let weighted = this.state.weightedSoles.get(leg);
      if (!weighted) {
        let root = leg;
        while (root.parent && !root.userData.animalSoles) root = root.parent;
        const body = root.parent?.getObjectByName('skin_body') as SkinnedMesh | undefined;
        if (body?.isSkinnedMesh) {
          const indices = body.geometry.getAttribute('skinIndex'),
            weights = body.geometry.getAttribute('skinWeight'),
            vertices: number[] = [];
          for (let i = 0; i < indices.count; i++) {
            let major = 0;
            for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, major)) major = k;
            let owner: Object3D | null = body.skeleton.bones[indices.getComponent(i, major)];
            while (owner && owner !== leg) owner = owner.parent;
            if (owner) vertices.push(i);
          }
          weighted = { body, vertices };
          this.state.weightedSoles.set(leg, weighted);
        }
      }
      if (weighted)
        for (const i of weighted.vertices)
          bottom = Math.min(bottom, weighted.body.getVertexPosition(i, vertex).applyMatrix4(weighted.body.matrixWorld).y);
    }
    return bottom;
  }
  bones(j: Record<string, number[]>, shoulders?: number[]): Bone[] {
    const list: [string, string | number[] | undefined, string | number[] | undefined, number][] = [
      ['thighL', 'legL', 'shinL', 0.065],
      ['shinL', 'shinL', 'footL', 0.045],
      ['thighR', 'legR', 'shinR', 0.065],
      ['shinR', 'shinR', 'footR', 0.045],
      ['spine', 'hip', shoulders, 0.1],
      ['neck', shoulders, 'head', 0.06],
      ['upperArmL', 'armL', 'foreArmL', 0.04],
      ['foreArmL', 'foreArmL', 'handL', 0.035],
      ['upperArmR', 'armR', 'foreArmR', 0.04],
      ['foreArmR', 'foreArmR', 'handR', 0.035],
    ];
    const at = (v: string | number[] | undefined) => (typeof v === 'string' ? j[v] : v);
    return list.flatMap(([name, a, b, radius]) => {
      const pa = at(a),
        pb = at(b);
      return pa && pb ? [{ name, a: pa as Vec3, b: pb as Vec3, radius }] : [];
    });
  }
  near(p: number[]): TriangleSet[] {
    return (this.state.staticSets ?? []).filter(
      s => p[0] >= s.box.min[0] - 2 && p[0] <= s.box.max[0] + 2 && p[2] >= s.box.min[2] - 2 && p[2] <= s.box.max[2] + 2,
    );
  }
}
