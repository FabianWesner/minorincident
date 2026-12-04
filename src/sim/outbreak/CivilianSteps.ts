/** Commands for level-owned work at fixed points of the civilian tick. Each observation consumes only work performed
 * during that observation; ordinary outbreak routines and struggle resolution remain in Outbreak. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

export class CivilianSteps {
  private readonly steppedActors = new Set<number>();
  constructor(
    private readonly world: SimWorld,
    private readonly routine: (actor: EntitySnapshot) => void,
    private readonly held: (actor: EntitySnapshot) => void,
  ) {}
  /** Mark work completed by the owner during the current civilian observation. */
  complete(actorId: number): void {
    this.steppedActors.add(actorId);
  }
  followRoutine(actorId: number): void {
    const actor = this.world.entities.get(actorId);
    if (!actor?.civilian) return;
    this.routine(actor);
    this.steppedActors.add(actorId);
  }
  stepHeld(actorId: number): void {
    const actor = this.world.entities.get(actorId);
    if (!actor?.civilian) return;
    this.held(actor);
    this.steppedActors.add(actorId);
  }
  observe(type: 'civilian.hidden' | 'civilian.ready' | 'civilian.sheltered', actorId: number): boolean {
    this.steppedActors.delete(actorId);
    this.world.systems.npcs!.events.emit({ type, tick: this.world.tick, actorId });
    return this.steppedActors.delete(actorId);
  }
}
