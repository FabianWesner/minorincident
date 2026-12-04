import type { EntitySnapshot } from '../../../sim/world/types';
import { megaAlpha } from '../../../data/megaAlpha';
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
