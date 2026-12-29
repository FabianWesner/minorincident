import type { SimWorld } from '../../../sim/root/SimWorld';
import type { NavGrid } from '../../../sim/nav/NavGrid';
import type { EntitySnapshot } from '../../../sim/world/types';
import { megaAlpha } from './constants';
/** Give the L10-owned actor its persistent pursuit and physical state after the ordinary Alpha spawn. */
export function preparePursuitActor(e: EntitySnapshot, placedResident: boolean, speed: number, radius: number): void {
  const b = e.infected!;
  delete b.alphaType;
  b.pursuit = true;
  b.hidden = !placedResident;
  b.speed = speed;
  e.combat!.radius = radius;
  e.health.current = e.health.max = megaAlpha.hp;
}

/** A newly streamed prop can surround the hidden coarse actor. Use its ordinary walk-out before exposing the solid body. */
export function walkHiddenPursuerClear(world: SimWorld, e: EntitySnapshot, nav: NavGrid, radius: number, walk: () => void): boolean {
  if (!e.infected!.hidden || nav.clear(e.transform.x, e.transform.z, radius)) return false;
  walk();
  world.spatial.set(e.id, e.transform.x, e.transform.z);
  return true;
}
