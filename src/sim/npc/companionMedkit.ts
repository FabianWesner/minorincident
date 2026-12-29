import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Companion } from './types';

/** Keep the stored medkit hidden and attached while the corgi is hidden/out of play, until delivery. */
export function updateStoredMedkit(world: SimWorld, e: EntitySnapshot, c: Companion): void {
  const item = world.entities.get(c.stored!.id),
    pickup = item?.pickup;
  if (!item || !pickup || !('kind' in pickup) || pickup.kind !== 'medkit' || pickup.collected) {
    delete c.stored;
    return;
  }
  pickup.carriedBy = e.id;
  item.hidden = true;
}

/** Put a full-health fetched medkit in the corgi's backpack (capacity one). */
export function storeMedkit(world: SimWorld, e: EntitySnapshot, c: Companion, item: EntitySnapshot): void {
  if (c.stored) return;
  item.pickup!.carriedBy = e.id;
  c.stored = { id: item.id };
  updateStoredMedkit(world, e, c);
}

/** Deliver the stored medkit when the courier is below half health; a failed/no-longer-useful delivery keeps it stored. */
export function deliverStoredMedkit(world: SimWorld, e: EntitySnapshot, c: Companion, item: EntitySnapshot, player: EntitySnapshot): void {
  const pickup = item.pickup;
  if (!pickup || !('kind' in pickup) || pickup.kind !== 'medkit') {
    delete c.stored;
    return;
  }
  const health = player.health.current;
  Object.assign(item.transform, { x: player.transform.x, z: player.transform.z });
  delete pickup.carriedBy;
  if (!world.systems.pickups?.deliver(item.id)) {
    pickup.carriedBy = e.id;
    item.hidden = true;
    return;
  }
  delete c.stored;
  const healed = player.health.current - health;
  world.events.emit({
    type: 'corgi.fetched',
    tick: world.tick,
    id: e.id,
    pickupId: item.id,
    kind: pickup.kind,
    item: pickup.item,
    ...(healed > 0 ? { healed } : {}),
  });
  world.events.emit({ type: 'corgi.sound', tick: world.tick, sourceId: e.id, position: { ...e.transform }, kind: 'happy' });
}

/** Below half health a stored medkit is run to the courier and handed over; true when this owns the tick. */
export function runStoredMedkit(world: SimWorld, e: EntitySnapshot, c: Companion, player: EntitySnapshot): boolean {
  if (!c.stored || e.hidden || player.health.current <= 0 || player.health.current * 2 >= player.health.max) return false;
  const stored = world.entities.get(c.stored.id),
    pickup = stored?.pickup;
  if (stored && pickup && 'kind' in pickup && pickup.kind === 'medkit' && !pickup.collected) {
    c.state = 'fetch';
    world.followers.run(e, {
      mode: 'companion',
      slot: { x: player.transform.x, z: player.transform.z, reachM: 0.9 },
      pace: { baseMs: 9 },
    });
    if (dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 1.4)
      deliverStoredMedkit(world, e, c, stored, player);
    return true;
  }
  delete c.stored;
  return false;
}
