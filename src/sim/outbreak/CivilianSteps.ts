/** Commands for level-owned work at fixed points of the civilian tick. Each observation consumes only work performed
 * during that observation; ordinary outbreak routines and struggle resolution remain in Outbreak. */
import { reactHeld } from '../npc/threatReaction';
import { ClaimPoint } from '../core/ClaimPoint';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

export class CivilianSteps {
  private readonly stepped = new ClaimPoint<number>();
  constructor(
    private readonly world: SimWorld,
    private readonly routine: (actor: EntitySnapshot) => void,
    private readonly held: (actor: EntitySnapshot) => void,
  ) {}
  /** Mark work completed by the owner during the current civilian observation. */
  complete(actorId: number): void {
    this.stepped.claim(actorId);
  }
  followRoutine(actorId: number): void {
    const actor = this.world.entities.get(actorId);
    if (!actor?.civilian) return;
    // A level-held routine still reacts to infected (shared rule): the reaction owns the tick until calm.
    if (!reactHeld(this.world, actor)) this.routine(actor);
    this.stepped.claim(actorId);
  }
  stepHeld(actorId: number): void {
    const actor = this.world.entities.get(actorId);
    if (!actor?.civilian) return;
    this.held(actor);
    this.stepped.claim(actorId);
  }
  observe(type: 'civilian.hidden' | 'civilian.ready' | 'civilian.sheltered', actorId: number): boolean {
    return (
      this.stepped.ask(actorId, () => this.world.systems.npcs!.events.emit({ type, tick: this.world.tick, actorId })) === true
    );
  }
}
