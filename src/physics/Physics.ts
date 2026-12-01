// Adapted from folio-2025 by Bruno Simon (MIT).
import * as RAPIER from '@dimforge/rapier3d-compat';
import { survivor } from '../data/survivor';
import { FIXED_DT } from '../core/Clock';
import type { Lifecycle } from '../core/Lifecycle';
import type { Aabb } from '../content/districts/types';
import type { ScenarioDefinition } from '../sim/district/loader';
import { dSin, dCos } from '../core/deterministicMath';

let initialized: Promise<void> | undefined;
/** Identical pinned WASM build in Node and the browser. Owns all native allocations. */
export class Physics implements Lifecycle {
  world: RAPIER.World | null = null;
  private ground: ScenarioDefinition['ground'] | null = null;
  playerBody: RAPIER.RigidBody | null = null;
  playerCollider: RAPIER.Collider | null = null;
  characterController: RAPIER.KinematicCharacterController | null = null;
  private prepared = false;
  async init(): Promise<void> {
    await (initialized ??= RAPIER.init());
  }
  load(scenario: ScenarioDefinition): void {
    this.reset();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const world = this.world,
      mapNew = world.mapNewSoftBodies.bind(world);
    // Rapier's tear-wrapper maintenance scans every fixed collider on each tick.
    // Rigid-body API calls already maintain their wrappers. Keep the full path
    // for soft bodies or any raw/wrapped topology mismatch.
    world.mapNewSoftBodies = () => {
      if (
        world.softBodies.len() ||
        world.softBodies.raw.len() ||
        world.bodies.len() !== world.bodies.raw.len() ||
        world.colliders.len() !== world.colliders.raw.len() ||
        world.impulseJoints.len() !== world.impulseJoints.raw.len() ||
        world.multibodyJoints.len()
      )
        mapNew();
    };
    this.world.timestep = FIXED_DT;
    this.ground = scenario.ground;
    const ground = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(scenario.ground.center?.x ?? 0, -0.1, scenario.ground.center?.z ?? 0),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(scenario.ground.width / 2, 0.1, scenario.ground.depth / 2), ground);
    const p = { ...scenario.player };
    // A grounded capsule needs the support clearance above its sweep controller skin.
    if (scenario.survivor && p.y >= survivor.height / 2 - 0.001 && p.y < survivor.height / 2 + 0.005) p.y = survivor.height / 2 + 0.005;
    this.playerBody = this.world.createRigidBody(
      (scenario.survivor ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic())
        .setTranslation(p.x, p.y, p.z)
        .lockRotations(),
    );
    this.playerCollider = this.world.createCollider(
      (scenario.survivor
        ? RAPIER.ColliderDesc.capsule(survivor.height / 2 - survivor.radius, survivor.radius)
        : RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5)
      )
        .setFriction(0)
        .setCollisionGroups(0x00010001),
      this.playerBody,
    );
    for (const wall of scenario.walls ?? [])
      if (!wall.navOnly)
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(wall.halfX, wall.halfY, wall.halfZ).setTranslation(wall.x, wall.y, wall.z));
    if (scenario.survivor) {
      this.characterController = this.world.createCharacterController(0.005);
      this.characterController.setSlideEnabled(true);
      this.characterController.enableAutostep(0.4, 0.2, false);
      this.characterController.enableSnapToGround(0.1);
      // PO #15: walking into a dynamic prop shoves it (contact impulses) instead of stepping onto it.
      this.characterController.setApplyImpulsesToDynamicBodies(true);
      this.characterController.setCharacterMass(70);
    }
    // Populate query structures before the first character sweep.
    if (scenario.survivor) this.world.step();
  }
  /** Fixture support is finite; walking beyond its edge must still fall. */
  floorHeight(x: number, z: number): number {
    const g = this.ground;
    return g && Math.abs(x - (g.center?.x ?? 0)) <= g.width / 2 && Math.abs(z - (g.center?.z ?? 0)) <= g.depth / 2 ? 0 : -Infinity;
  }
  /** Static layout boxes retain their authored orientation in fixed Rapier colliders. */
  addStatic(aabb: Aabb, origin: [number, number]): number {
    if (aabb.navOnly) return -1;
    const f = aabb.navFootprint,
      half = aabb.max.map((v, i) => (v - aabb.min[i]) / 2);
    const desc = RAPIER.ColliderDesc.cuboid(f?.halfX ?? half[0], half[1], f?.halfZ ?? half[2]);
    if (f) desc.setRotation({ x: 0, y: dSin(f.yaw / 2), z: 0, w: dCos(f.yaw / 2) });
    return this.world!.createCollider(
      desc.setTranslation(
        (f?.x ?? (aabb.min[0] + aabb.max[0]) / 2) + origin[0],
        (aabb.min[1] + aabb.max[1]) / 2,
        (f?.z ?? (aabb.min[2] + aabb.max[2]) / 2) + origin[1],
      ),
    ).handle;
  }
  update(): void {
    if (!this.world) return;
    const world = this.world;
    world.timestep = FIXED_DT;
    world.step(undefined, {
      // L9 upper transport shells supplement vehicle-to-vehicle contact only.
      // Road furniture and support keep the ordinary chassis collision shape.
      filterContactPair: (a, b) =>
        world.getCollider(a).collisionGroups() === 0x00020002 && world.getCollider(b).collisionGroups() === 0x00020002
          ? RAPIER.SolverFlags.COMPUTE_IMPULSE
          : null,
      filterIntersectionPair: () => true,
    });
  }
  /** Exercise cold WASM solver/sweep paths during loading, without advancing the
   * playable world or emitting simulation events. The temporary world owns all allocations. */
  prepare(): void {
    if (this.prepared || !this.world) return;
    const warm = RAPIER.World.restoreSnapshot(this.world.takeSnapshot());
    try {
      // Deserialization already populated every wrapper in this fixed clone.
      if (!warm.softBodies.len() && !warm.softBodies.raw.len()) warm.mapNewSoftBodies = () => {};
      const controller = warm.createCharacterController(0.005);
      const collider = this.playerCollider && warm.getCollider(this.playerCollider.handle);
      for (let i = 0; i < 8; i++) {
        if (collider) controller.computeColliderMovement(collider, { x: 0.01, y: -0.01, z: 0.01 });
        warm.step();
      }
      this.prepared = true;
    } finally {
      warm.free();
    }
  }
  /** E11 removable doors/props. The caller owns the handle until removed or reset. */
  addBlocker(wall: NonNullable<ScenarioDefinition['walls']>[number]): number {
    return this.world!.createCollider(RAPIER.ColliderDesc.cuboid(wall.halfX, wall.halfY, wall.halfZ).setTranslation(wall.x, wall.y, wall.z))
      .handle;
  }
  removeBlocker(handle: number): void {
    if (handle < 0) return;
    const collider = this.world!.getCollider(handle);
    if (collider) this.world!.removeCollider(collider, true);
  }
  reset(): void {
    this.prepared = false;
    this.ground = null;
    this.characterController = null;
    this.playerCollider = null;
    this.playerBody = null;
    this.world?.free();
    this.world = null;
  }
  dispose(): void {
    this.reset();
  }
  get bodyCount(): number {
    return this.world?.bodies.len() ?? 0;
  }
  get colliderCount(): number {
    return this.world?.colliders.len() ?? 0;
  }
}
