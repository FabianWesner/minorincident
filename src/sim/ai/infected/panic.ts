import { personal } from '../../../core/agent';
import { dHypot } from '../../../core/deterministicMath';
import { infectedTraits } from '../../../data/infected';
import { moveAgent } from '../../locomotion/AgentMotion';
import { keyed } from '../../world/AgentKeys';
import type { EntitySnapshot } from '../../world/types';
import { panicsFromFire } from '../../status/behaviour';
import { place } from './bodies';
import type { InfectedSystem } from './InfectedSystem';

/** Depart from the courier, veering away from each nearby escort. The normal motor
 * still owns turn rate, swept movement, ground support, pins and planted feet. */
export function escapeFire(sys: InfectedSystem, e: EntitySnapshot, courier: EntitySnapshot): boolean {
  const tick = sys.world.tick;
  if (!panicsFromFire(e, tick)) return false;
  e.combat!.attacking = false;
  const knockdown = e.combat!.reaction;
  if (!e.locomotion || e.infected!.hidden || e.emerging || (knockdown?.heavy && tick < knockdown.until)) return true;
  const t = e.transform,
    agent = keyed(e);
  const phase = tick + Math.floor(89 * personal(agent, 291));
  const dx = t.x - courier.transform.x,
    dz = t.z - courier.transform.z;
  const dist = dHypot(dx, dz) || 1;
  const swerve = (personal(agent, 391 + Math.floor(phase / 24)) - 0.5) * 2.4;
  let x = (dx - dz * swerve) / dist,
    z = (dz + dx * swerve) / dist;
  for (const other of sys.approachParty) {
    if (other === courier || other.health.current <= 0) continue;
    const rx = t.x - other.transform.x,
      rz = t.z - other.transform.z;
    const d = dHypot(rx, rz);
    if (d >= 4 || !d) continue;
    x += (rx * (4 - d)) / d;
    z += (rz * (4 - d)) / d;
  }
  const pace = phase % 89 < 12 ? 0.35 : e.infected!.legLost || infectedTraits(e.archetype)?.view?.crawls ? 0.75 : 4.7;
  const scale = pace / (dHypot(x, z) || 1);
  moveAgent(e, x * scale, z * scale, sys.infectedNav, tick);
  t.y = (sys.world.systems.districts?.groundHeight(t.x, t.z) ?? 0) + 0.7;
  place(sys, e);
  return true;
}
