import { mourn } from './packIntent';
import { personal, sideOf } from '../../../core/agent';
import { dAtan2, dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { ordinaryZombie } from '../../../data/infected';
import { moveAgent } from '../../locomotion/AgentMotion';
import { keyed } from '../../world/AgentKeys';
import type { EntitySnapshot } from '../../world/types';
import type { BodiesContext } from './bodies';

const neighbours: number[] = [];

/** Only bystanders startle. Never interrupt a telegraph or chain a series of kills into a stun lock. */
export function witnessFall(sys: BodiesContext, fallen: EntitySnapshot) {
  const { world } = sys,
    tick = world.tick;
  world.spatial.query({ ...fallen.transform, r: 2.8 }, neighbours, false);
  for (const id of neighbours) {
    const other = world.entities.get(id),
      b = other?.infected;
    if (!other || !b || b.state !== 'chase' || other.health.current <= 0 || !ordinaryZombie(other) || b.specialAttack) continue;
    if (world.systems.combat!.query.visible(other.transform, fallen.transform)) {
      if (b.human?.targetId === 1) mourn(other, tick);
      if (tick < (b.tactic?.until ?? -90) + 90 || personal(keyed(other), keyed(fallen).key) > 0.42) continue;
      b.tactic = { kind: 'recoil', until: tick + 9 };
      b.cooldown = Math.max(b.cooldown, tick + 9);
    }
  }
}

/** Close footwork is paid for out of recovery. No sidestepping a fleeing target or an authored focus order. */
export function closeFootwork(sys: BodiesContext, e: EntitySnapshot, player: EntitySnapshot, d: number): boolean {
  const b = e.infected!,
    tick = sys.world.tick,
    v = player.survivor?.velocity;
  if (
    d < 0.01 ||
    d > 2.5 ||
    player.riding != null ||
    b.legLost ||
    player.survivor?.knockdown ||
    (v && dHypot(v.x, v.z) >= 1.5) ||
    tick < (b.human?.focusUntil ?? 0)
  )
    return false;
  const agent = keyed(e),
    dx = (e.transform.x - player.transform.x) / d,
    dz = (e.transform.z - player.transform.z) / d;
  const fx = dCos(player.transform.yaw),
    fz = -dSin(player.transform.yaw);
  const front = dx * fx + dz * fz,
    cross = fx * dz - fz * dx;
  const attack = player.survivor?.attack;
  if (
    attack &&
    player.survivor?.animation === 'swing' &&
    tick < attack.activeAt &&
    front > 0.35 &&
    tick >= (b.tactic?.until ?? -90) + 90 &&
    personal(agent, attack.combo + 83) < 0.4
  ) {
    b.tactic = { kind: 'backstep', until: tick + 10 };
    b.cooldown = Math.max(b.cooldown, tick + 10);
  }
  const ended = b.strike?.endedAt;
  // Decide once at the end of a completed strike cycle, including on a restore.
  if (ended !== undefined && tick === b.cooldown && (b.tactic?.until ?? 0) < ended) {
    const roll = personal(agent, 107 + b.strike!.count);
    if (roll < 0.32) {
      sys.world.spatial.query({ ...player.transform, r: 4.5 }, neighbours, false);
      for (const id of neighbours) {
        const mate = sys.world.entities.get(id);
        if (!mate || mate === e || mate.health.current <= 0 || mate.infected?.human?.targetId !== 1) continue;
        const arriving = dHypot(mate.transform.x - player.transform.x, mate.transform.z - player.transform.z);
        if (arriving > 2.5 || roll < 0.16) {
          b.tactic = { kind: arriving > 2.5 ? 'wait' : 'feint', until: tick + (arriving > 2.5 ? 13 : 9) };
          b.cooldown = b.tactic.until;
          break;
        }
      }
    }
  }
  const tactic = b.tactic && b.tactic.until > tick ? b.tactic.kind : undefined;
  if (!tactic && (ended === undefined || tick >= b.cooldown || tick - ended < 8 || d > 1.65 || front < -0.75)) return false;
  if (!tactic) {
    sys.world.spatial.query({ ...player.transform, r: 3.5 }, neighbours, false);
    if (
      !neighbours.some(id => {
        const mate = sys.world.entities.get(id);
        return mate && mate !== e && mate.health.current > 0 && mate.infected?.human?.targetId === 1;
      })
    )
      return false;
  }
  const side = Math.abs(cross) < 0.12 ? sideOf(agent) : Math.sign(cross);
  const tangent = tactic ? 0 : side * 1.65;
  const radial = tactic === 'backstep' ? 2.4 : tactic ? 0 : (1.22 - d) * 4;
  if (radial || tangent) {
    const vx = dx * radial - dz * tangent,
      vz = dz * radial + dx * tangent;
    const goal = { x: e.transform.x + vx * 0.16, z: e.transform.z + vz * 0.16 };
    if (
      !sys.infectedNav.clear(goal.x, goal.z, e.combat!.radius) ||
      !sys.world.solids.clear({ ...goal, y: e.transform.y }, e.combat!.radius, e.id)
    )
      return false;
    moveAgent(e, vx, vz, sys.infectedNav, tick);
  }
  e.transform.yaw = -dAtan2(-dz, -dx);
  return true;
}
