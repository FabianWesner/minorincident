import { ColliderDesc, JointData, RigidBodyDesc, World, type RigidBody } from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Impact } from './Impact';
import type { JointOffsets, Link } from './JointOffsets';

// Sim and clips own the pelvis, footing and landing. Solve deviations from that moving pose
// in actor space, with the waist pinned and angular drives pulling back to the sampled clip.
const links: Link[] = ['torso', 'head', 'armL', 'armR', 'foreArmL', 'foreArmR'];
const parents = [-1, 0, 0, 0, 2, 3];
const q = new Quaternion(),
  v = new Vector3();
const zero = { x: 0, y: 0, z: 0 };

class Puppet {
  readonly bodies: RigidBody[] = [];
  readonly rest: Vector3[] = [];
  hit?: Impact;
  constructor(world: World, x: number) {
    const waist = world.createRigidBody(RigidBodyDesc.fixed().setTranslation(x, 0, 0));
    for (let i = 0; i < links.length; i++) {
      const parent = this.bodies[parents[i]] ?? waist;
      const half = i === 0 ? 0.19 : 0.11;
      const anchor = { x: 0, y: [0, 0.19, 0.15, 0.15, -0.11, -0.11][i], z: i === 2 ? -0.19 : i === 3 ? 0.19 : 0 };
      const socket = { x: 0, y: i < 2 ? -half : half, z: 0 };
      const p = new Vector3().copy(parent.translation()).add(anchor).sub(socket);
      this.rest.push(p);
      const body = world.createRigidBody(RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setAngularDamping(9).setCanSleep(false));
      world.createCollider(
        ColliderDesc.cuboid(0.08, half, 0.07)
          .setMass(i === 0 ? 14 : i === 1 ? 4 : 2)
          .setCollisionGroups(0),
        body,
      );
      world.createImpulseJoint(JointData.spherical(anchor, socket), parent, body, true);
      this.bodies.push(body);
    }
    this.reset();
  }
  reset(hit?: Impact) {
    this.hit = hit;
    this.bodies.forEach((body, i) => {
      body.setEnabled(!!hit);
      if (!hit) return;
      body.setTranslation(this.rest[i], true);
      body.setRotation(q.identity(), true);
      body.setLinvel(zero, true);
      const struck = hit.zone === 'arm' ? (hit.side < 0 ? 2 : 3) : hit.zone === 'head' ? 1 : hit.zone === 'leg' ? -1 : 0;
      const speed = hit.strength * (i === struck ? (i < 2 ? 13 : -16) : i === 0 ? 4 : i === 1 ? 5 : -3);
      body.setAngvel(v.set(hit.lateral, hit.spin, -hit.forward).multiplyScalar(speed), true);
    });
  }
  drive() {
    for (const body of this.bodies) {
      const r = body.rotation();
      const gain = r.w < 0 ? 5 : -5;
      body.setAngvel(v.copy(body.angvel()).addScaledVector(r, gain).clampLength(0, 18), true);
    }
  }
  write(out: JointOffsets, weight: number) {
    this.bodies.forEach((body, i) => {
      const parent = this.bodies[parents[i]];
      if (parent) q.copy(parent.rotation()).invert();
      else q.identity();
      const angle = q.multiply(local.copy(body.rotation())).angleTo(identity);
      out.rotate(links[i], q.slerp(identity, 1 - weight * Math.min(1, 0.6 / (angle || 1))));
    });
  }
}
const identity = new Quaternion(),
  local = new Quaternion();

export class ActiveRig {
  private readonly world = new World(zero);
  private readonly slots: Puppet[];
  private tick = -1;
  constructor() {
    this.world.timestep = 1 / 60;
    this.world.numSolverIterations = 3;
    this.slots = [0, 3, 6].map(x => new Puppet(this.world, x));
  }
  advance(tick: number, selected: Impact[]) {
    for (const slot of this.slots) if (slot.hit && !selected.includes(slot.hit)) slot.reset();

    const start = Math.max(this.tick + 1, tick - 3);
    for (let t = start; t <= tick; t++) {
      for (const hit of selected) {
        if (hit.tick <= t && !this.slots.some(s => s.hit === hit)) this.slots.find(s => !s.hit)!.reset(hit);
      }
      for (const slot of this.slots) if (slot.hit) slot.drive();
      this.world.step();
    }
    this.tick = tick;
  }
  write(hit: Impact, out: JointOffsets, weight: number) {
    const slot = this.slots.find(s => s.hit === hit);
    slot?.write(out, weight);
    return !!slot;
  }
  dispose() {
    this.world.free();
  }
}
