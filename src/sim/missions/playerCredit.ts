/**
 * Result-card attribution (PO 2026-12-17, L9 card "Infected taken down 0, Survivors saved 4": "I didn't rescue a single survivor,
 * so why is that shown? And I ran over lots and lots of zombies, but it says zero here."). Read-only over the world: it never
 * changes a hit, and its bookkeeping is not gameplay state.
 *
 * The courier's own: her weapons, melee, kicks, mounted/vehicle guns and rockets (all hit with sourceId 1); props, hazards and
 * fires she damaged or lit (`playerDamageSource`, which carries through barrel chains and spreading fire); the vehicle she drives
 * (vehicles.active) and her bicycle; light obstacles her vehicle rammed. Not hers: allies, soldiers, AI or scripted vehicles (the
 * train, the L2 truck ride, the bus), other infected.
 */
import { SimPhase } from '../../core/EventBus';
import type { SimWorld } from '../root/SimWorld';
import type { GameEvent } from '../world/types';

/** A hold that breaks within this many ticks of the courier's hit on the holder is her rescue. */
const freedByPlayerTicks = 120;

export function playerCaused(world: SimWorld, sourceId: number): boolean {
  if (sourceId === 1) return true;
  const source = world.entities.get(sourceId);
  if (!source) return false;
  if (source.playerDamageSource) return true;
  // Only the courier rides the bicycle/motorbike.
  if (source.bicycle) return true;
  if (source.vehicle) return world.systems.vehicles?.active === sourceId;
  // Rammed obstacles fly from the impact of the vehicle she drives.
  return !!source.destructible?.rammed && world.systems.vehicles?.active != null;
}

/** The mission's result counters for take-downs and rescues by the courier. */
export class ResultCredit {
  private readonly freedIds = new Set<number>();
  /** The last tick the courier hit each infected. */
  private readonly hits = new Map<number, number>();
  constructor(
    private readonly world: SimWorld,
    stops: (() => void)[],
  ) {
    stops.push(
      world.events.on(
        'combat.hit',
        event => {
          if (event.type !== 'combat.hit' || world.entities.get(event.targetId)?.faction !== 'infected') return;
          if (playerCaused(world, event.sourceId)) this.hits.set(event.targetId, world.tick);
        },
        SimPhase.missions,
      ),
    );
  }
  /** An infected she took down (down or killed). Finishing a body that already lies down (amount 0) counted when it went down. */
  takedown(event: Extract<GameEvent, { type: 'combat.hit' | 'combat.kill' }>): boolean {
    if (this.world.entities.get(event.targetId)?.faction !== 'infected') return false;
    if (event.downed === undefined && event.amount === 0) return false;
    return playerCaused(this.world, event.sourceId);
  }
  /** A released hold counts as her rescue only when she hit the holder just before (once per person). A hold that breaks by
   * itself, by an ally or a self-rescue shove is not hers. */
  freed(id: number, holderId: number | undefined): boolean {
    const hit = holderId === undefined ? undefined : this.hits.get(holderId);
    if (hit === undefined || this.world.tick - hit > freedByPlayerTicks || this.freedIds.has(id)) return false;
    this.freedIds.add(id);
    return true;
  }
}
