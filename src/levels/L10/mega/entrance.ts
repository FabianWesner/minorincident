import { finale } from '../data/finale';
import { respawnHold } from '../../../sim/missions/Respawn';
import { Status } from '../../../sim/status/Status';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { MegaPursuit } from './MegaPursuit';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { dHypot, dAtan2 } from '../../../core/deterministicMath';

export type FinaleMegaStage = 'waiting' | 'heading' | null;

/** Which staged finale phase the Mega is in (null: old save or no finale charge). */
export function finaleMegaStage(world: SimWorld, e: EntitySnapshot): FinaleMegaStage {
  const state = world.systems.missions?.state;
  if (
    !e.infected?.pursuit ||
    !state ||
    !state.states['finale-beats-ready'] ||
    state.states['legacy-finale'] ||
    !state.states['cure-installed'] ||
    state.states['cure-released']
  )
    return null;
  if (!state.states['mega-arrived'] && !state.states['mega-dead']) return 'waiting';
  if (state.states['mega-arrived'] && !state.states['cure-cable-cut'] && !state.states['mega-dead'] && e.health.current > 0)
    return 'heading';
  return null;
}

/** Keep the Mega offstage until the 80 % breach; then it heads for the console cable before joining the fight.
 * Returns true when this helper consumed the actor's tick, undefined to hand it to ordinary pursuit. */
export function driveFinaleMega(world: SimWorld, pursuit: MegaPursuit, e: EntitySnapshot): boolean | undefined {
  const stage = finaleMegaStage(world, e);
  if (!stage) return undefined;
  const b = e.infected!;
  if (b.specialAttack) world.systems.infected?.cancelSpecial(e.id);
  if (e.combat) e.combat.attacking = false;
  if (stage === 'waiting') {
    e.hidden = true;
    b.hidden = true;
    b.state = 'idle';
    return true;
  }
  if (respawnHold(world)) {
    e.hidden = false;
    b.hidden = false;
    b.state = 'chase';
    return true;
  }
  const consoleAt = world.systems.missions!.def.anchors['cure-console'];
  if (!consoleAt) return undefined;
  e.hidden = false;
  b.hidden = false;
  b.state = 'chase';
  pursuit.state.mode = 'detailed';
  const dx = consoleAt.x - e.transform.x,
    dz = consoleAt.z - e.transform.z,
    d = dHypot(dx, dz);
  if (d <= finale.entrance.reachRadiusM) {
    e.transform.yaw = -dAtan2(dz, dx);
    return true;
  }
  if (Status.stunned(e, world.tick)) return true;
  if (pursuit.steerTo(e, consoleAt, 7.4) === 'no-route') return false;
  world.spatial.set(e.id, e.transform.x, e.transform.z);
  return true;
}
