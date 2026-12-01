/**
 * The courier's see-through subject for one frame: her body (and the bike or vehicle she rides), the corgi beside
 * her, living infected within the melee ring and an optional level objective point. GameView passes the result to
 * the occluder cut, the hull reveal and the foliage thinning. It also owns the companion lookup the frame uses.
 */
import { Box3 } from 'three/webgpu';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import { seeThrough } from '../SeeThrough';

interface BoundsSource {
  playerBounds(out: Box3): boolean;
}

export interface RevealInput {
  current: Transform;
  bicycle: BoundsSource | null;
  vehicles: BoundsSource | null;
  entityAssets: BoundsSource | null;
  /** Scripted vehicle seat (the reveal covers the whole vehicle with a light retain). */
  seated: boolean;
  /** Objective the cut must clear as well (levelOcclusion). */
  objective: { x: number; z: number } | undefined;
  /** Radius of living infected the disc clears. */
  infectedRadius: number;
}

export class RevealSubject {
  /** Courier plus vehicle, companion, nearby infected and objective. */
  readonly subject = new Box3();
  /** Her own body only, slimmer than the subject: the on-foot hull disc. */
  readonly courier = new Box3();
  private readonly vehicle = new Box3();
  private readonly part = new Box3();
  private readonly near: number[] = [];
  companionId = -1;
  private companionSearch = 0;

  /** The live companion (found by a scan once a second while none is known). */
  companion(world: SimWorld): EntitySnapshot | undefined {
    let pet = this.companionId >= 0 ? world.entities.get(this.companionId) : undefined;
    if (pet?.companion) return pet;
    pet = undefined;
    if (this.companionSearch++ % 60 === 0)
      for (const e of world.entities.iterate())
        if (e.companion) {
          pet = e;
          this.companionId = e.id;
          break;
        }
    return pet;
  }

  /** Builds the subject and sets the hull retain uniform; returns the companion position when it joined the subject. */
  update(world: SimWorld, input: RevealInput): { x: number; y: number; z: number } | undefined {
    const { current } = input;
    const feet = current.y - 0.7;
    this.subject.min.set(current.x - 0.55, feet, current.z - 0.55);
    this.subject.max.set(current.x + 0.55, feet + 1.9, current.z + 0.55);
    this.courier.min.set(current.x - 0.35, feet, current.z - 0.35);
    this.courier.max.set(current.x + 0.35, feet + 1.8, current.z + 0.35);
    if ((world.entities.get(1) as { riding?: number } | undefined)?.riding !== undefined && input.bicycle?.playerBounds(this.vehicle))
      this.subject.union(this.vehicle);
    const inVehicle = !!(input.vehicles?.playerBounds(this.vehicle) || input.entityAssets?.playerBounds(this.vehicle));
    if (inVehicle) {
      if (input.seated) this.subject.copy(this.vehicle);
      else this.subject.union(this.vehicle);
    }
    seeThrough.retain.value = input.seated
      ? 0.18
      : inVehicle || this.subject.max.x - this.subject.min.x > 2 || this.subject.max.z - this.subject.min.z > 2
        ? 0.35
        : 0;
    if (input.objective) {
      this.part.min.set(input.objective.x - 2, 0, input.objective.z - 2);
      this.part.max.set(input.objective.x + 2, 3.2, input.objective.z + 2);
      this.subject.union(this.part);
    }
    // The disc also clears the corgi next to her, else its tail dissolves into occluder dots.
    let revealed: Transform | undefined;
    const pet = this.companion(world);
    if (pet && !pet.hidden && Math.hypot(pet.transform.x - current.x, pet.transform.z - current.z) < 2.6) {
      revealed = pet.transform;
      this.part.min.set(pet.transform.x - 0.5, feet, pet.transform.z - 0.5);
      this.part.max.set(pet.transform.x + 0.5, feet + 0.8, pet.transform.z + 0.5);
      this.subject.union(this.part);
    }
    // On foot, living infected within the melee ring stay visible under a near-side roof.
    if (!world.entities.get(1)?.hidden)
      for (const id of world.spatial.query({ x: current.x, z: current.z, r: input.infectedRadius }, this.near, false)) {
        const e = world.entities.get(id);
        if (!e?.infected || e.hidden || e.infected.hidden || e.health.current <= 0) continue;
        this.part.min.set(e.transform.x - 0.45, feet, e.transform.z - 0.45);
        this.part.max.set(e.transform.x + 0.45, feet + 1.9, e.transform.z + 0.45);
        this.subject.union(this.part);
      }
    return revealed;
  }
}
