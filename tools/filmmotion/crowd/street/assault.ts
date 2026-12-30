// What the game says of an attack, as the few numbers that the film's figures need: asked on the page, sent along to the worker (letter.ts).
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { strikeRange } from '../../../../src/sim/ai/infected/melee';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { Assault } from './attacks';

type Bodies = Partial<Pick<SimWorld, 'solids'>> & { readonly tick: number; readonly entities: { get(id: number): EntitySnapshot | undefined } };
/** Metres a tick of the leap at the end of a windup, as in `resolve` there; whoever is not in here strikes where he stands. */
const paces: Record<string, number> = { lunge: 7 / 60, charge: 8 / 60, pin: 7.5 / 60, pounce: 7 / 60, cling: 0.1 };
/** Whom an infected goes for, by the game's own order (sim/ai/infected/melee.ts, `victimOf`). */
function victim(world: Bodies, e: EntitySnapshot) {
  const b = e.infected!, led = b.pressureTarget && world.tick < b.pressureTarget.until ? world.entities.get(b.pressureTarget.id) : undefined;
  if (b.state === 'bite') return b.human?.biteTargetId || 0;
  return (led && led.health.current > 0 && !led.hidden ? led.id : 0) || b.human?.targetId || b.heardTargetId || 1;
}
/** Nothing for whoever does not attack somebody just now. `hits`: the game has just said that he does. */
export function assaultOf(world: Bodies, e: EntitySnapshot, hits = false): Assault | undefined {
  const b = e.infected;
  // The victim of a blow at a barricade or a thing is `targetId`: that is no body.
  if (!b || b.targetId || (!hits && b.state !== 'attack' && b.state !== 'bite' && !(b.grabUntil > world.tick) && !(b.strike?.endedAt !== undefined && world.tick - b.strike.endedAt < 40))) return;
  const on = victim(world, e), to = on ? world.entities.get(on) : undefined;
  if (!to || to.hidden || to.companion || to.civilian?.pet || to.civilian?.adult === false || to.escort?.child) return;
  // Test the attack corridor before the worker takes its step. The game
  // can award a hit across a gap too narrow for the drawn shoulders.
  const dx = to.transform.x - e.transform.x, dz = to.transform.z - e.transform.z, d = Math.hypot(dx, dz);
  const blocked = !!world.solids && d > 0.1 && (hits || b.state === 'attack' || b.state === 'bite') &&
    world.solids.sweepStatics(e.transform, 0.18, e, { x: dx / d, z: dz / d }, d) < d;
  return { on, blocked, move: b.strike?.move, count: b.strike?.count ?? b.attackId, side: b.strike?.side ?? (b.attackId % 2 ? 1 : -1), ended: b.strike?.endedAt ?? -1, last: b.activeUntil, reach: strikeRange(undefined as never, e, to) + 0.15, pace: b.special === 'grab' ? b.speed / 60 : (paces[b.special] ?? 0), held: b.grabUntil || 0 };
}
