import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** The corgi when it can answer the lure: present, visible, on foot and not hiding. */
export function lureCompanion(world: SimWorld): EntitySnapshot | undefined {
  for (const e of world.entities.iterate()) {
    if (!e.companion) continue;
    if (e.hidden || e.passengerOf !== undefined || e.companion.riding || e.companion.state === 'hide' || e.health.current <= 0)
      return undefined;
    return e;
  }
  return undefined;
}

/** True when the corgi lure can be pressed now; otherwise G does nothing and costs no cooldown. */
export function corgiLureAvailable(world: SimWorld): boolean {
  return !!lureCompanion(world);
}
