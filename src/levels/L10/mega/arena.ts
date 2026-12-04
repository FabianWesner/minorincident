import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { l10MegaArena } from '../rules';
type MegaArena = typeof l10MegaArena;
import type { MegaPursuitState } from './pursuitTypes';
import type { NavGrid } from '../../../sim/nav/NavGrid';
import type { SteerResult } from '../../../sim/steering/steer';
import { dist } from '../../../core/maths';
import { Status } from '../../../sim/status/Status';
import { worldFlag } from '../../../sim/level/worldFlags';
interface ArenaContext {
  world: SimWorld;
  state: MegaPursuitState;
  grid: NavGrid;
  radius: number;
  resident(x: number, z: number): boolean;
  steerTo(e: EntitySnapshot, target: { x: number; z: number }): SteerResult;
}
  /** While the courier holds her position, an arena Mega waits at the leash edge on the line to her (undefined: the shared brain fights). */
function holdArena(
    ctx: ArenaContext,
    e: EntitySnapshot,
    player: EntitySnapshot,
    rule: MegaArena,
    arena: { x: number; z: number },
    leash: number,
    mission: NonNullable<SimWorld['systems']['missions']>,
  ): boolean | undefined {
    const s = ctx.state,
      b = e.infected!;
    // While the courier holds her position and the Mega has entered the arena, it belongs to the arena. A courier who leaves the leash disc does not drag it down the cleared road: it waits at the edge on the
    // line to her (and fights her there if she is within reach), and returns with her. Ongoing specials finish; HP and cooldowns are untouched.
    const states = mission.state.states,
      dm = dist(e.transform, arena);
    if (dm <= leash + 4) states[rule.enteredState] = true;
    if (states[rule.enteredState] && dist(player.transform, arena) > leash) {
      const gap = dist(e.transform, player.transform);
      if (dm > leash + 4 || gap > 8) {
        b.hidden = false;
        s.mode = 'detailed';
        b.state = 'chase';
        e.combat!.attacking = false;
        const pd = dist(player.transform, arena),
          scale = (leash - 3) / pd;
        const edge = { x: arena.x + (player.transform.x - arena.x) * scale, z: arena.z + (player.transform.z - arena.z) * scale };
        if (dist(e.transform, edge) > 1.5) {
          const target = ctx.grid.clear(edge.x, edge.z, ctx.radius) ? edge : arena;
          // The Mega's wide-clearance grid can have no path to the leash edge even when the shared Alpha nav can route or
          // breach there: hand this tick to the ordinary chase brain so a failed leash search cannot freeze the finale.
          if (ctx.steerTo(e, target) === 'no-route') return false;
        }
        ctx.world.spatial.set(e.id, e.transform.x, e.transform.z);
        return true;
      }
      // Within 8 m of the courier at the edge: the shared Alpha brain fights her (below).
    }
    return undefined;
  }
export function driveArena(ctx: ArenaContext, e: EntitySnapshot, player: EntitySnapshot): boolean | undefined {
  const b = e.infected!, s = ctx.state, tick = ctx.world.tick;
    const mission = ctx.world.systems.missions,
      rule = ctx.world.level?.id === 'L10' ? l10MegaArena : undefined,
      arena = rule && mission?.def.anchors[rule.anchor],
      leash = rule?.radiusM ?? null;
    if (
      b.megaPhase === 3 &&
      arena &&
      leash !== null &&
      dist(e.transform, arena) <= leash &&
      dist(e.transform, arena) > 3 &&
      !Status.stunned(e, tick) &&
      b.grabUntil <= tick &&
      tick >= (b.specialRecoveryUntil ?? 0) &&
      b.state !== 'attack'
    ) {
      b.hidden = false;
      b.state = 'chase';
      s.mode = 'detailed';
      if (ctx.steerTo(e, arena) === 'no-route') return false;
      ctx.world.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    if (
      rule &&
      arena &&
      leash !== null &&
      mission &&
      worldFlag(ctx.world, 'holdingPosition') &&
      !worldFlag(ctx.world, 'hostilesCalmed') &&
      ctx.resident(e.transform.x, e.transform.z) &&
      !Status.stunned(e, tick) &&
      b.grabUntil <= tick &&
      (b.specialRecoveryUntil ?? 0) <= tick &&
      b.state !== 'attack' &&
      !e.combat!.attacking
    ) {
      const held = holdArena(ctx, e, player, rule, arena, leash, mission);
      if (held !== undefined) return held;
    }
  return undefined;
}
