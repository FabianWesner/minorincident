/**
 * OccupantStore owns the seated character copies of one vehicle view: the drivable cars and story trucks
 * (VehicleView) and the scripted coaches and convoys (EntityAssets). It keeps one VehicleOccupant per actor id
 * (with its asset as owner key), at most one load in flight per actor, the fallback seat nodes, and the lifetime
 * rule: a copy that is replaced or invalidated is removed and disposed, and a load that finishes after dispose()
 * disposes its own copy.
 */
import { Group } from 'three/webgpu';
import { EntityCache, type EpochClock } from '../EntityCache';
import type { VehicleOccupant } from './VehicleOccupant';

export class OccupantStore {
  private readonly copies: EntityCache<VehicleOccupant>;
  private readonly loads: EntityCache<Promise<void>>;
  private readonly seats: EntityCache<Group>;
  private disposed = false;

  /** `epoch`: the restore epoch the copies follow (ids are reused after an in-place restore); `load` builds a copy. */
  constructor(
    epoch: EpochClock,
    private readonly loadCopy: (actorId: number, asset: string) => Promise<VehicleOccupant>,
  ) {
    this.copies = new EntityCache<VehicleOccupant>(epoch, copy => {
      copy.removeFromParent();
      copy.dispose();
    });
    this.loads = new EntityCache<Promise<void>>(epoch);
    this.seats = new EntityCache<Group>(epoch);
  }
  /** The actor's copy; with `asset`, undefined (and the stale copy dropped) when the copy shows another look. */
  get(actorId: number, asset?: string): VehicleOccupant | undefined {
    return this.copies.get(actorId, asset);
  }
  has(actorId: number, asset?: string): boolean {
    return this.copies.has(actorId, asset);
  }
  loading(actorId: number): boolean {
    return this.loads.has(actorId);
  }
  values(): MapIterator<VehicleOccupant> {
    return this.copies.values();
  }
  /** Start loading the actor's copy unless a load is in flight; `prepare` runs on the new copy before it replaces the old one. */
  request(actorId: number, asset: string, prepare?: (copy: VehicleOccupant) => void): void {
    if (this.loads.has(actorId)) return;
    this.loads.set(
      actorId,
      this.loadCopy(actorId, asset)
        .then(copy => {
          if (this.disposed) {
            copy.dispose();
            return;
          }
          prepare?.(copy);
          this.adopt(copy);
        })
        .finally(() => this.loads.delete(actorId)),
    );
  }
  /** Keep a copy built elsewhere (a loading prewarm), replacing and disposing the actor's previous copy. */
  adopt(copy: VehicleOccupant): void {
    // A copy of another look is released by the owner-keyed lookup; one of the same look is disposed here.
    const previous = this.copies.get(copy.actorId, copy.asset);
    if (previous && previous !== copy) previous.dispose();
    this.copies.set(copy.actorId, copy, copy.asset);
  }
  /** A fallback seat node for the actor (created on first use). */
  seat(actorId: number): Group {
    let seat = this.seats.get(actorId);
    if (!seat) {
      seat = new Group();
      this.seats.set(actorId, seat);
    }
    return seat;
  }
  /** Every load in flight. */
  ready(): Promise<unknown> {
    return Promise.all(this.loads.values());
  }
  dispose(): void {
    this.disposed = true;
    for (const copy of this.copies.values()) copy.dispose();
    this.copies.clear();
    this.seats.clear();
  }
}
